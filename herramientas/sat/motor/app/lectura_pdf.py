# -*- coding: utf-8 -*-
"""Lectura de la Constancia de Situación Fiscal (CSF) y de la Opinión del cumplimiento (32-D)."""
import hashlib
import io
import re
import unicodedata

RFC_PAT = r"[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}"


def texto_pdf(data: bytes, max_paginas=6) -> str:
    import pdfplumber
    partes = []
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for pag in pdf.pages[:max_paginas]:
            partes.append(pag.extract_text() or "")
    return "\n".join(partes)


def _sin_acentos(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def identificar(data: bytes):
    """Regresa ('CSF' | '32D' | None, texto)."""
    if not data or not data.startswith(b"%PDF"):
        return None, ""
    try:
        txt = texto_pdf(data)
    except Exception:
        return None, ""
    u = _sin_acentos(txt).upper()
    if "CONSTANCIA DE SITUACION FISCAL" in u or "CEDULA DE IDENTIFICACION FISCAL" in u:
        return "CSF", txt
    if "OPINION" in u and "CUMPLIMIENTO" in u:
        return "32D", txt
    return None, txt


def _buscar(pat, txt, flags=re.I, grupo=1, defecto=""):
    m = re.search(pat, txt, flags)
    return m.group(grupo).strip() if m else defecto


def _seccion(txt, inicio_pat, fin_pats):
    m = re.search(inicio_pat, txt, re.I)
    if not m:
        return ""
    resto = txt[m.end():]
    fin = len(resto)
    for p in fin_pats:
        mf = re.search(p, resto, re.I)
        if mf and mf.start() < fin:
            fin = mf.start()
    return resto[:fin]


# El SAT a veces quita los espacios en el texto del PDF ("Estatusenelpadrón:"), por eso \s* en todo
_PIE = re.compile(r"(p[aá]gina\s*\[?\d+\]?\s*de\s*\[?\d+\]?|cadena\s*original|sello\s*digital|"
                  r"sus\s*datos\s*personales|contactos|marcasat|sat\.gob\.mx|\|\|)", re.I)
_FIN_CSF = [r"Sus\s*datos\s*personales", r"Cadena\s*Original", r"Sello\s*Digital", r"P[aá]gina\s*\d+\s*de\s*\d+\s*$"]
_FECHA = re.compile(r"\d{2}/\d{2}/\d{4}")


def leer_csf(txt: str) -> dict:
    d = {}
    d["rfc"] = _buscar(r"RFC:\s*(" + RFC_PAT + ")", txt, 0)
    d["idcif"] = _buscar(r"idCIF:?\s*(\d{6,})", txt)
    razon = _buscar(r"Denominaci[oó]n\s*/\s*Raz[oó]n\s*Social:\s*(.+)", txt)
    if razon:
        d["nombre"] = razon
    else:
        n = _buscar(r"Nombre\s*\(s\):\s*(.+)", txt)
        a1 = _buscar(r"Primer\s*Apellido:\s*(.+)", txt)
        a2 = _buscar(r"Segundo\s*Apellido:\s*(.+)", txt)
        d["nombre"] = " ".join(x for x in (n, a1, a2) if x)
    est = _buscar(r"Estatus\s*en\s*el\s*padr[oó]n:\s*([A-ZÁÉÍÓÚÑ ]+?)\s*(?:\n|Fecha|$)", txt)
    d["estatus"] = est.upper().strip()
    d["codigo_postal"] = _buscar(r"C[oó]digo\s*Postal:\s*(\d{5})", txt)
    f = re.search(r"\|\|(\d{4})/(\d{2})/(\d{2})\s+\d{2}:\d{2}(?::\d{2})?\|", txt)   # fecha de la cadena original
    d["fecha_emision"] = f"{f.group(3)}/{f.group(2)}/{f.group(1)}" if f else ""

    # Regímenes
    sec = _seccion(txt, r"Reg[ií]menes\s*:", [r"Obligaciones\s*:"] + _FIN_CSF)
    regs = []
    for linea in sec.splitlines():
        linea = linea.strip()
        if not linea or re.search(r"fecha\s+inicio", linea, re.I) or _PIE.search(linea):
            continue
        nombre = _FECHA.split(linea)[0].strip(" -")
        if len(nombre) > 4 and nombre not in regs:
            regs.append(nombre)
    d["regimenes"] = regs

    # Obligaciones: huella para detectar altas/bajas
    sec = _seccion(txt, r"Obligaciones\s*:", _FIN_CSF)
    lineas = []
    for linea in sec.splitlines():
        linea = re.sub(r"\s+", " ", linea).strip()
        if not linea or re.search(r"descripci[oó]n\s*de\s*la\s*obligaci[oó]n", linea, re.I) or _PIE.search(linea):
            continue
        lineas.append(re.sub(r"\s+", "", _sin_acentos(linea).upper()))   # sin espacios: estable entre días
    d["obligaciones_num"] = sum(1 for l in lineas if _FECHA.search(l))
    d["obligaciones_huella"] = hashlib.sha1("\n".join(sorted(lineas)).encode()).hexdigest()[:12] if lineas else ""
    return d


def leer_32d(txt: str) -> dict:
    d = {}
    plano = re.sub(r"[ \t]+", " ", txt)
    u = _sin_acentos(plano).upper()
    sentido = ""
    cadena = re.search(r"\|\|(" + RFC_PAT + r")\|([0-9A-Z]{8,})\|(\d{2}-\d{2}-\d{4})\|([A-Z])\|", plano)
    m = re.search(r"SENTIDO\s*:?\s*(POSITIV[OA]|NEGATIV[OA]|INSCRITO SIN OBLIGACIONES|NO INSCRITO)", u) or \
        re.search(r"SENTIDO\s*\n[^\n]{0,200}?\b(POSITIVO|NEGATIVO|INSCRITO SIN OBLIGACIONES|NO INSCRITO)\b", u)
    if m:
        sentido = m.group(1)
    elif cadena and cadena.group(4) in ("P", "N"):
        sentido = {"P": "POSITIVO", "N": "NEGATIVO"}[cadena.group(4)]
    else:
        m = re.search(r"OPINION\s+(?:DEL CUMPLIMIENTO\s+)?(?:EN SENTIDO\s+)?(POSITIVA|NEGATIVA)", u)
        if m:
            sentido = m.group(1)
        elif "INSCRITO SIN OBLIGACIONES" in u:
            sentido = "INSCRITO SIN OBLIGACIONES"
        elif "NO INSCRITO" in u or "NO SE ENCUENTRA INSCRITO" in u:
            sentido = "NO INSCRITO"
        else:
            pos, neg = len(re.findall(r"\bPOSITIV[OA]\b", u)), len(re.findall(r"\bNEGATIV[OA]\b", u))
            sentido = "POSITIVO" if pos > neg else ("NEGATIVO" if neg > pos else "")
    sentido = {"POSITIVA": "POSITIVO", "NEGATIVA": "NEGATIVO"}.get(sentido, sentido)
    d["sentido"] = sentido
    folio = cadena.group(2) if cadena else _buscar(r"Folio\s*:?\s*([0-9]{2}[A-Z]{2}[0-9]{6,})", plano)
    if not folio:   # encabezado de tabla "Folio | Clave de R.F.C. | Nombre…" y valores en la línea siguiente
        lineas = [l.strip() for l in plano.splitlines()]
        for i, l in enumerate(lineas):
            if re.match(r"Folio\b", l, re.I):
                for sig in lineas[i + 1:i + 4]:
                    m = re.match(r"([0-9A-Z]{8,})\b", sig)
                    if m and not re.fullmatch(RFC_PAT, m.group(1)):
                        folio = m.group(1)
                        break
                break
    if not folio:
        folio = _buscar(r"\b(\d{2}[A-Z]{2}\d{6,})\b", plano)
    d["folio"] = folio
    rfcs = re.findall(RFC_PAT, plano)
    d["rfc"] = (cadena.group(1) if cadena else "") or \
        _buscar(r"R\.?\s?F\.?\s?C\.?\s*:?\s*\n?\s*(" + RFC_PAT + ")", plano, 0) or (rfcs[0] if rfcs else "")
    f = re.search(r"(\d{1,2}\s+de\s+[a-záéíóú]+\s+de\s+\d{4})\s*,?\s*a\s+las\s+(\d{1,2}:\d{2})", plano, re.I)
    d["fecha_revision"] = f"{f.group(1)} {f.group(2)}" if f else ""
    motivos = []
    if sentido == "NEGATIVO":
        for linea in plano.splitlines():
            l = linea.strip()
            if re.search(r"omisi[oó]n|cr[eé]dito|inconsistenc|no localizado|pendiente|sin presentar|69-?B|"
                         r"restringid|cancelad|no presentad", l, re.I) and len(l) > 8:
                motivos.append(l)
            if len(motivos) >= 8:
                break
    d["motivos"] = " | ".join(motivos)[:500]
    return d


# ----------------------------------------------------------------------------- huella (v2.0)
_EMISION = re.compile(r"\bA\s+\d{1,2}\s+DE\s+[A-ZÁÉÍÓÚ]+\s+DE\b", re.I)
_CORTE_CSF = re.compile(r"Cadena\s*Original|Sus\s*datos\s*personales|Sello\s*Digital", re.I)


def huella(tipo: str, txt: str, datos: dict = None) -> str:
    """Firma del CONTENIDO del documento, sin lo que cambia todos los días (fecha de emisión,
    folio, cadena original y sello). Dos PDF con la misma huella dicen lo mismo."""
    if tipo == "32D":
        d = datos if datos is not None else leer_32d(txt)
        motivos = sorted(m.strip().upper() for m in (d.get("motivos") or "").split("|") if m.strip())
        base = (d.get("sentido") or "") + "\n" + "\n".join(motivos)
    else:
        m = _CORTE_CSF.search(txt or "")
        cuerpo = (txt or "")[:m.start()] if m else (txt or "")
        lineas = []
        for linea in cuerpo.splitlines():
            if _EMISION.search(linea):
                continue
            linea = re.sub(r"^(social)\s+\d{4}$", r"\1", linea.strip(), flags=re.I)   # año del renglón de emisión
            linea = re.sub(r"\s+", "", _sin_acentos(linea).upper())
            if linea:
                lineas.append(linea)
        base = "\n".join(sorted(lineas))      # el SAT a veces cambia el orden de las obligaciones
    return hashlib.sha1(base.encode("utf-8")).hexdigest()[:16] if base.strip() else ""
