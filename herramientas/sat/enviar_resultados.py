"""
Envía a Delgrow Flow los resultados que dejó el programa de descarga del SAT (DelGrow_SAT_Diario).

Lee la carpeta de salida del programa (por omisión Documentos\\SAT Diario):
  - _Resumen\\historial.csv          -> una revisión por cliente y corrida
  - _Sistema\\Estado\\ultimo_estado.json -> vencimiento de la e.firma y detalle de errores de la última corrida
  - RFC - Nombre\\...\\RFC_CSF_AAAAMMDD.pdf y RFC_32D_AAAAMMDD.pdf -> los PDFs de esa corrida
y los manda a la API de la app (POST /sat/revisiones y PUT /sat/revisiones/:id/pdf/:tipo).

Seguridad: NO toca la e.firma (.cer, .key ni contraseña); solo lee los resultados ya descargados.
La clave de envío (SAT_API_KEY) se pide por variable de entorno, nunca por parámetro ni se imprime.

Uso (desde cualquier carpeta; solo biblioteca estándar de Python 3.9+):
  set DELGROWFLOW_URL=https://servidor/api
  set SAT_API_KEY=<la misma clave que tiene el servidor>
  python enviar_resultados.py                 (envía lo de hoy)
  python enviar_resultados.py --desde 2026-12-01
  python enviar_resultados.py --simular       (muestra qué enviaría, sin enviar)

Reenviar es seguro: el servidor actualiza la misma revisión (mismo RFC y fecha) sin duplicarla.
El vencimiento de la e.firma y los errores solo se conocen de la última corrida de cada cliente: las anteriores van sin
ellos. La versión 1.2 del programa no los deja en disco (la pantalla muestra «Sin dato»).
"""

import argparse
import csv
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime
from pathlib import Path

LOTE = 100
MAX_ESPERAS = 5  # por petición; el servidor abre un cupo nuevo de escrituras cada minuto


def carpeta_salida(argumento):
    texto = argumento or os.environ.get("DELGROWSAT_SALIDA")
    if not texto:
        cfg_ruta = Path(__file__).resolve().parent / "motor" / "app" / "config.json"
        try:
            cfg = json.loads(cfg_ruta.read_text(encoding="utf-8"))
            texto = cfg.get("carpeta_salida")
        except (OSError, ValueError):
            texto = None
    texto = texto or r"%USERPROFILE%\Documents\SAT Diario"
    return Path(os.path.expandvars(texto)).expanduser()


def lista(texto, separador):
    return [p.strip() for p in (texto or "").split(separador) if p.strip()]


MESES = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
]
CARPETA_DOC = {"CSF": "Constancia de Situación Fiscal", "32D": "Opinión 32-D"}


def ruta_historial(salida):
    """Ubicación del CSV en v2.0+ (`Resúmenes\\Historial de revisiones.csv`) o v1.2 (`_Resumen\\historial.csv`)."""
    v2 = salida / "Resúmenes" / "Historial de revisiones.csv"
    if v2.exists():
        return v2
    v1 = salida / "_Resumen" / "historial.csv"
    if v1.exists():
        return v1
    return v2


def leer_historial(salida, desde):
    """Filas del historial desde `desde` (date), una por RFC y fecha, la última gana."""
    ruta = ruta_historial(salida)
    if not ruta.exists():
        raise SystemExit(f"No existe {ruta}. Corre primero el programa de descarga.")
    revisiones = {}
    with open(ruta, encoding="utf-8-sig", newline="") as f:
        for fila in csv.DictReader(f):
            try:
                momento = datetime.strptime(fila["fecha"].strip(), "%d/%m/%Y %H:%M")
            except (KeyError, ValueError):
                continue
            if momento.date() < desde:
                continue
            rfc = (fila.get("rfc") or "").strip().upper()
            revisiones[(rfc, momento)] = (momento, fila)
    return [revisiones[k] for k in sorted(revisiones, key=lambda k: (k[1], k[0]))]


def leer_estado(salida):
    """Estado que guarda el motor por RFC. Si falta o está dañado, el envío sigue sin esos datos."""
    try:
        estado = json.loads((salida / "_Sistema" / "Estado" / "ultimo_estado.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return estado if isinstance(estado, dict) else {}


def fecha_iso(texto):
    """`dd/mm/AAAA` -> `AAAA-MM-DD`, o None."""
    try:
        return datetime.strptime(texto or "", "%d/%m/%Y").strftime("%Y-%m-%d")
    except (TypeError, ValueError):
        return None


def a_revision(momento, fila, estado):
    sentido = (fila.get("opinion") or "").strip()
    opinion = sentido.lower()
    # El estado solo describe la última corrida de cada RFC: no se aplica a las anteriores.
    ultimo = estado.get((fila.get("rfc") or "").strip().upper()) or {}
    if ultimo.get("ultima_revision") != momento.strftime("%d/%m/%Y %H:%M"):
        ultimo = {}
    return {
        "rfc": (fila.get("rfc") or "").strip().upper(),
        "nombre": (fila.get("nombre") or "").strip(),
        "fecha_revision": momento.strftime("%Y-%m-%d %H:%M:%S"),
        "metodo": "efirma",
        "csf_ok": (fila.get("csf_ok") or "").strip() == "Sí",
        "opinion_ok": (fila.get("opinion_ok") or "").strip() == "Sí",
        "opinion": opinion if opinion in ("positivo", "negativo") else "",
        # Va aparte de `opinion`: un servidor anterior a la rebanada 195 lo ignora en vez de rechazar el lote.
        "sentido_32d": sentido,
        "folio_32d": (fila.get("folio_32d") or "").strip(),
        "estatus": (fila.get("estatus") or "").strip(),
        "regimenes": lista(fila.get("regimenes"), ";"),
        "codigo_postal": (fila.get("codigo_postal") or "").strip() or None,
        "alertas": lista(fila.get("alertas"), "|"),
        "efirma_vence": fecha_iso(ultimo.get("efirma_vence")),
        "errores": ultimo.get("errores") or [],
    }


def buscar_pdf(salida, rfc, marca, momento):
    """PDF de esa corrida en estructura v2.0+ (fechado o vigente) o v1.2."""
    clientes_dir = salida / "Clientes"
    if clientes_dir.is_dir():
        mes = f"{momento:%m} {MESES[momento.month - 1]}"
        nombre_fechado = f"{marca} {rfc} {momento:%d-%m-%Y}.pdf"
        nombre_vigente = f"{marca} VIGENTE - {rfc}.pdf"
        carpetas = [*clientes_dir.glob(f"{rfc} - *"), clientes_dir / rfc]
        for carpeta in carpetas:
            fechado = carpeta / CARPETA_DOC[marca] / f"{momento:%Y}" / mes / nombre_fechado
            if fechado.is_file():
                return fechado
        for carpeta in carpetas:
            vigente = carpeta / nombre_vigente
            if vigente.is_file():
                return vigente

    nombre_v1 = f"{rfc}_{marca}_{momento:%Y%m%d}.pdf"
    for carpeta in [*salida.glob(f"{rfc} - *"), salida / rfc]:
        candidato = carpeta / f"{momento:%Y}" / f"{momento:%m}" / nombre_v1
        if candidato.is_file():
            return candidato
    return None


def segundos_de_espera(error):
    """Lo que pide el servidor en `Retry-After` (hasta 5 minutos), o un minuto; con un segundo de margen."""
    try:
        segundos = int(error.headers.get("Retry-After"))
    except (TypeError, ValueError):
        segundos = 60
    return (segundos if 0 < segundos <= 300 else 60) + 1


def llamar(url, clave, metodo, cuerpo, tipo):
    solicitud = urllib.request.Request(
        url, data=cuerpo, method=metodo, headers={"Content-Type": tipo, "X-Api-Key": clave}
    )
    esperas = 0
    while True:
        try:
            with urllib.request.urlopen(solicitud, timeout=60) as r:
                return json.loads(r.read().decode("utf-8") or "{}")
        except urllib.error.HTTPError as e:
            if e.code == 429 and esperas < MAX_ESPERAS:
                esperas += 1
                segundos = segundos_de_espera(e)
                print(f"El servidor llegó a su límite por minuto; se continúa en {segundos} segundos.", flush=True)
                time.sleep(segundos)
                continue
            detalle = e.read().decode("utf-8", "replace")[:300]
            raise SystemExit(f"El servidor respondió {e.code} en {metodo} {url}: {detalle}")
        except urllib.error.URLError as e:
            raise SystemExit(f"No se pudo conectar con {url}: {e.reason}")


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--desde", help="AAAA-MM-DD; por omisión, hoy", default=None)
    p.add_argument("--salida", help="Carpeta de salida del programa de descarga", default=None)
    p.add_argument("--simular", action="store_true", help="No envía: muestra lo que enviaría")
    a = p.parse_args()

    desde = datetime.strptime(a.desde, "%Y-%m-%d").date() if a.desde else date.today()
    salida = carpeta_salida(a.salida)
    filas = leer_historial(salida, desde)
    if not filas:
        print(f"No hay revisiones desde {desde:%d/%m/%Y} en {salida}.")
        return 0

    base = (os.environ.get("DELGROWFLOW_URL") or "").rstrip("/")
    clave = os.environ.get("SAT_API_KEY") or ""
    if not a.simular and (not base or not clave):
        raise SystemExit("Define DELGROWFLOW_URL y SAT_API_KEY antes de enviar (o usa --simular).")

    estado = leer_estado(salida)
    revisiones = [a_revision(m, f, estado) for m, f in filas]
    pdfs = []
    for (momento, _), rev in zip(filas, revisiones):
        for tipo, marca, ok in (("csf", "CSF", rev["csf_ok"]), ("32d", "32D", rev["opinion_ok"])):
            ruta = buscar_pdf(salida, rev["rfc"], marca, momento) if ok else None
            if ruta:
                pdfs.append((rev["rfc"], rev["fecha_revision"], tipo, ruta))

    print(f"{len(revisiones)} revisiones y {len(pdfs)} PDFs desde {desde:%d/%m/%Y}.")
    if a.simular:
        for r in revisiones:
            print(f"  {r['rfc']}  {r['fecha_revision']}  32-D: {r['sentido_32d'] or '-'}  CSF: {'ok' if r['csf_ok'] else 'no'}"
                  f"  e.firma vence: {r['efirma_vence'] or '-'}  errores: {len(r['errores'])}")
        return 0

    ids = {}
    for i in range(0, len(revisiones), LOTE):
        cuerpo = json.dumps({"revisiones": revisiones[i : i + LOTE]}).encode("utf-8")
        respuesta = llamar(f"{base}/sat/revisiones", clave, "POST", cuerpo, "application/json")
        for r, guardada in zip(revisiones[i : i + LOTE], respuesta["revisiones"]):
            ids[(r["rfc"], r["fecha_revision"])] = guardada["id"]
    enviados = 0
    for rfc, fecha, tipo, ruta in pdfs:
        llamar(f"{base}/sat/revisiones/{ids[(rfc, fecha)]}/pdf/{tipo}", clave, "PUT", ruta.read_bytes(), "application/pdf")
        enviados += 1
    print(f"Listo: {len(revisiones)} revisiones y {enviados} PDFs enviados.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
