# -*- coding: utf-8 -*-
"""Historial, detección de cambios y Excel resumen diario con la identidad DelGrow®."""
import csv
import glob
import json
import os
from datetime import datetime
from pathlib import Path

import rutas

NAVY, SKY, GRIS420, GRIS427, TEXTO2 = "111E30", "5ABBF1", "BFBFBF", "E5E6EB", "46536A"
CAMPOS_HIST = ["fecha", "rfc", "nombre", "opinion", "folio_32d", "estatus", "regimenes", "codigo_postal",
               "csf_ok", "opinion_ok", "alertas"]


# ----------------------------------------------------------------------------- estado anterior
def _ruta_estado(salida: Path) -> Path:
    return rutas.Rutas(salida).ultimo_estado


def cargar_estado(salida: Path) -> dict:
    ruta = _ruta_estado(salida)
    if ruta.exists():
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    return {}


def guardar_estado(salida: Path, estado: dict):
    ruta = _ruta_estado(salida)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(estado, f, ensure_ascii=False, indent=2)


def comparar(res: dict, previo: dict) -> list:
    """Lista de cambios contra la última lectura exitosa del mismo RFC."""
    cambios = []
    if not previo:
        return cambios
    op, csf = res.get("opinion") or {}, res.get("csf") or {}
    if op.get("ok") and previo.get("opinion") and op["datos"].get("sentido") != previo["opinion"]:
        cambios.append(f"Opinión 32-D: {previo['opinion']} → {op['datos'].get('sentido') or '¿?'}")
    if csf.get("ok"):
        d = csf["datos"]
        if previo.get("estatus") and d.get("estatus") != previo["estatus"]:
            cambios.append(f"Estatus en el padrón: {previo['estatus']} → {d.get('estatus') or '¿?'}")
        if previo.get("regimenes") is not None and sorted(d.get("regimenes", [])) != sorted(previo["regimenes"]):
            cambios.append("Cambió el régimen fiscal")
        if previo.get("codigo_postal") and d.get("codigo_postal") != previo["codigo_postal"]:
            cambios.append(f"Domicilio fiscal: C.P. {previo['codigo_postal']} → {d.get('codigo_postal')}")
        if previo.get("obligaciones_huella") and d.get("obligaciones_huella") \
                and d["obligaciones_huella"] != previo["obligaciones_huella"]:
            cambios.append("Cambiaron las obligaciones fiscales en la CSF")
    return cambios


def actualizar_estado(estado: dict, res: dict):
    e = estado.setdefault(res["rfc"], {})
    e["nombre"] = res.get("nombre", "")
    # v2.0: lo que muestra el panel
    e["ultima_revision"] = res.get("fecha", "")
    e["errores"] = list(res.get("errores") or [])
    e["alertas"] = list(res.get("alertas") or [])
    if res.get("efirma_vence"):
        e["efirma_vence"] = res["efirma_vence"]
    if (res.get("opinion") or {}).get("ok"):
        e["opinion"] = res["opinion"]["datos"].get("sentido", "")
        e["folio_32d"] = res["opinion"]["datos"].get("folio", "")
        e["fecha_opinion"] = res["fecha"]
    if (res.get("csf") or {}).get("ok"):
        d = res["csf"]["datos"]
        for k in ("estatus", "regimenes", "codigo_postal", "obligaciones_huella", "idcif"):
            e[k] = d.get(k)
        e["fecha_csf"] = res["fecha"]


def anexar_historial(salida: Path, resultados: list):
    """Una fila por cliente por día: si hoy ya hubo otra corrida, sus filas se sustituyen."""
    ruta = rutas.Rutas(salida).historial
    ruta.parent.mkdir(parents=True, exist_ok=True)
    previas = []
    if ruta.exists():
        with open(ruta, encoding="utf-8-sig") as f:
            previas = list(csv.DictReader(f))
    dias = {r["fecha"][:10] for r in resultados}
    rfcs = {r["rfc"] for r in resultados}
    previas = [h for h in previas if not (h.get("fecha", "")[:10] in dias and h.get("rfc") in rfcs)]
    with open(ruta, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=CAMPOS_HIST, extrasaction="ignore")
        w.writeheader()
        for h in previas:
            w.writerow(h)
        for r in resultados:
            op = (r.get("opinion") or {})
            csf = (r.get("csf") or {})
            w.writerow({
                "fecha": r["fecha"], "rfc": r["rfc"], "nombre": r.get("nombre", ""),
                "opinion": op.get("datos", {}).get("sentido", "") if op.get("ok") else "",
                "folio_32d": op.get("datos", {}).get("folio", "") if op.get("ok") else "",
                "estatus": csf.get("datos", {}).get("estatus", "") if csf.get("ok") else "",
                "regimenes": "; ".join(csf.get("datos", {}).get("regimenes", [])) if csf.get("ok") else "",
                "codigo_postal": csf.get("datos", {}).get("codigo_postal", "") if csf.get("ok") else "",
                "csf_ok": "Sí" if csf.get("ok") else "No",
                "opinion_ok": "Sí" if op.get("ok") else "No",
                "alertas": " | ".join(r.get("alertas", [])),
            })
    return ruta


def leer_historial(salida: Path, maximo=3000) -> list:
    ruta = rutas.Rutas(salida).historial
    if not ruta.exists():
        return []
    with open(ruta, encoding="utf-8-sig") as f:
        filas = list(csv.DictReader(f))
    return filas[-maximo:]


# ----------------------------------------------------------------------------- Excel
def buscar_logo(cfg) -> str:
    if cfg.get("logo") and Path(os.path.expandvars(cfg["logo"])).exists():
        return os.path.expandvars(cfg["logo"])
    docs = Path(os.environ.get("USERPROFILE", str(Path.home()))) / "Documents"
    patron = str(docs / "Delgrow Business Solutions - Marca Registrada" / "**" / "DELGROW_LOGO-OF.png")
    hallados = glob.glob(patron, recursive=True)
    return hallados[0] if hallados else ""


def generar_excel(salida: Path, resultados: list, cfg, fecha: datetime) -> Path:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    F = "Arial"
    fill = lambda c: PatternFill("solid", start_color=c, end_color=c)
    lado = Side(style="thin", color=GRIS420)
    borde = Border(left=lado, right=lado, top=lado, bottom=lado)

    wb = Workbook()
    ws = wb.active
    ws.title = "Resumen"
    ws.sheet_view.showGridLines = False

    # Encabezado con logo oficial (si está en la PC)
    logo = buscar_logo(cfg)
    if logo:
        try:
            from openpyxl.drawing.image import Image as XLImage
            img = XLImage(logo)
            alto = 52
            img.width, img.height = int(img.width * alto / img.height), alto
            ws.add_image(img, "A1")
        except Exception:
            logo = ""
    ws.row_dimensions[1].height = 22
    ws.row_dimensions[2].height = 22
    ws["D1"] = "Monitoreo diario SAT · Constancia de Situación Fiscal y Opinión 32-D"
    ws["D1"].font = Font(name=F, size=14, bold=True, color=NAVY)
    ws["D2"] = f"» Ejecución del {fecha:%d/%m/%Y} a las {fecha:%H:%M} h"
    ws["D2"].font = Font(name=F, size=10, color=TEXTO2)

    n = len(resultados)
    pos = sum(1 for r in resultados if (r.get("opinion") or {}).get("datos", {}).get("sentido") == "POSITIVO")
    neg = sum(1 for r in resultados if (r.get("opinion") or {}).get("datos", {}).get("sentido") == "NEGATIVO")
    err = sum(1 for r in resultados if r.get("errores"))
    alr = sum(1 for r in resultados if r.get("alertas"))
    ws["D3"] = (f"» Clientes: {n}    » Positivas: {pos}    » Negativas: {neg}    "
                f"» Con alertas: {alr}    » Con errores: {err}")
    ws["D3"].font = Font(name=F, size=10, bold=True, color=NAVY)

    enc = ["RFC", "Nombre / razón social", "Acceso", "Opinión 32-D", "Folio 32-D", "Estatus padrón",
           "Régimen(es)", "C.P.", "e.firma vence", "Días", "Alertas y cambios", "CSF", "32-D", "Detalle de errores"]
    anchos = [15, 38, 9, 16, 17, 13, 42, 8, 13, 7, 52, 9, 9, 48]
    fila0 = 5
    for j, (t, a) in enumerate(zip(enc, anchos), start=1):
        c = ws.cell(row=fila0, column=j, value=t)
        c.font = Font(name=F, size=10, bold=True, color="FFFFFF")
        c.fill = fill(NAVY)
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = borde
        ws.column_dimensions[get_column_letter(j)].width = a
    ws.row_dimensions[fila0].height = 30

    for i, r in enumerate(resultados):
        fila = fila0 + 1 + i
        op = r.get("opinion") or {}
        csf = r.get("csf") or {}
        dop = op.get("datos", {}) if op.get("ok") else {}
        dcs = csf.get("datos", {}) if csf.get("ok") else {}
        vals = [
            r["rfc"], r.get("nombre", ""), "e.firma" if r.get("metodo", "efirma") == "efirma" else "CIEC",
            dop.get("sentido") or ("ERROR" if not op.get("ok") else "¿?"), dop.get("folio", ""),
            dcs.get("estatus") or ("ERROR" if not csf.get("ok") else "¿?"),
            "; ".join(dcs.get("regimenes", [])), dcs.get("codigo_postal", ""),
            r.get("efirma_vence", ""), r.get("efirma_dias", ""),
            "\n".join("» " + a for a in r.get("alertas", [])),
            "Abrir" if csf.get("archivo") else "", "Abrir" if op.get("archivo") else "",
            "\n".join(r.get("errores", [])),
        ]
        alterna = fill(GRIS427) if i % 2 else None
        for j, v in enumerate(vals, start=1):
            c = ws.cell(row=fila, column=j, value=v)
            c.font = Font(name=F, size=10, color=NAVY)
            c.border = borde
            c.alignment = Alignment(vertical="top", wrap_text=j in (2, 7, 11, 14),
                                    horizontal="center" if j in (3, 4, 6, 8, 9, 10, 12, 13) else "left")
            if alterna:
                c.fill = alterna
        if csf.get("archivo"):
            c = ws.cell(row=fila, column=12)
            c.hyperlink = Path(csf["archivo"]).as_uri()
            c.font = Font(name=F, size=10, color=NAVY, underline="single")
        if op.get("archivo"):
            c = ws.cell(row=fila, column=13)
            c.hyperlink = Path(op["archivo"]).as_uri()
            c.font = Font(name=F, size=10, color=NAVY, underline="single")
        # Resaltes (acento sky con texto navy, conforme al manual)
        if dop.get("sentido") and dop.get("sentido") != "POSITIVO":
            ws.cell(row=fila, column=4).fill = fill(SKY)
            ws.cell(row=fila, column=4).font = Font(name=F, size=10, bold=True, color=NAVY)
        if r.get("alertas"):
            ws.cell(row=fila, column=11).fill = fill(SKY)
            ws.cell(row=fila, column=11).font = Font(name=F, size=10, bold=True, color=NAVY)
        if r.get("errores"):
            for j in (1, 14):
                ws.cell(row=fila, column=j).font = Font(name=F, size=10, bold=True, color=NAVY)
            ws.cell(row=fila, column=14).fill = fill(GRIS420)

    ultima = fila0 + max(n, 1)
    ws.freeze_panes = ws.cell(row=fila0 + 1, column=3)
    ws.auto_filter.ref = f"A{fila0}:{get_column_letter(len(enc))}{ultima}"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.sheet_properties.pageSetUpPr.fitToPage = True

    # Historial
    wh = wb.create_sheet("Historial")
    wh.sheet_view.showGridLines = False
    cols = ["Fecha", "RFC", "Nombre", "Opinión 32-D", "Folio 32-D", "Estatus", "Régimen(es)", "C.P.",
            "CSF obtenida", "32-D obtenida", "Alertas"]
    claves = CAMPOS_HIST
    anch = [17, 15, 36, 16, 17, 12, 40, 8, 12, 12, 60]
    for j, (t, a) in enumerate(zip(cols, anch), start=1):
        c = wh.cell(row=1, column=j, value=t)
        c.font = Font(name=F, size=10, bold=True, color="FFFFFF")
        c.fill = fill(NAVY)
        c.border = borde
        c.alignment = Alignment(horizontal="center", vertical="center")
        wh.column_dimensions[get_column_letter(j)].width = a
    filas = list(reversed(leer_historial(salida)))
    for i, h in enumerate(filas, start=2):
        for j, k in enumerate(claves, start=1):
            c = wh.cell(row=i, column=j, value=h.get(k, ""))
            c.font = Font(name=F, size=10, color=NAVY)
            c.border = borde
            if i % 2 == 1:
                c.fill = fill(GRIS427)
    wh.freeze_panes = "A2"
    if filas:
        wh.auto_filter.ref = f"A1:{get_column_letter(len(cols))}{len(filas) + 1}"

    destino = rutas.Rutas(salida).resumen_excel(fecha)
    destino.parent.mkdir(parents=True, exist_ok=True)
    try:
        wb.save(destino)
    except PermissionError:      # el archivo del día está abierto en Excel
        destino = destino.with_name(f"{destino.stem} {fecha:%H%M}.xlsx")
        wb.save(destino)
    return destino
