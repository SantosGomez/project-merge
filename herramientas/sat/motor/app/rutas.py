# -*- coding: utf-8 -*-
"""Organización de la carpeta «SAT Diario» (v2.0).

SAT Diario\\
├─ Clientes\\
│  └─ RFC - NOMBRE\\
│     ├─ CSF VIGENTE - RFC.pdf          (la última, siempre al día)
│     ├─ 32D VIGENTE - RFC.pdf
│     ├─ Constancia de Situación Fiscal\\AAAA\\MM Mes\\CSF RFC DD-MM-AAAA.pdf
│     └─ Opinión 32-D\\AAAA\\MM Mes\\32D RFC DD-MM-AAAA.pdf
├─ Resúmenes\\
│  ├─ Historial de revisiones.csv
│  └─ AAAA\\MM Mes\\Resumen SAT DD-MM-AAAA.xlsx
├─ Descargas manuales\\                  (los PDF que bajes tú; se archivan solos)
└─ _Sistema\\  Bitácora, Diagnóstico, Estado
"""
import json
import os
import re
import time
from datetime import datetime
from pathlib import Path

MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre",
         "Octubre", "Noviembre", "Diciembre"]
CARPETA_DOC = {"CSF": "Constancia de Situación Fiscal", "32D": "Opinión 32-D"}
NOMBRE_DOC = {"CSF": "Constancia de Situación Fiscal", "32D": "Opinión del cumplimiento 32-D"}
RFC_PAT = r"[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}"
_INVALIDOS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


def limpiar(texto: str, maximo=60) -> str:
    t = _INVALIDOS.sub(" ", texto or "")
    t = re.sub(r"\s+", " ", t).strip(" .")
    return t[:maximo].strip(" .")


def carpeta_mes(fecha: datetime) -> str:
    return f"{fecha:%m} {MESES[fecha.month - 1]}"


def fecha_txt(fecha: datetime) -> str:
    return f"{fecha:%d-%m-%Y}"


class Rutas:
    def __init__(self, salida: Path):
        self.base = Path(salida)

    # -- carpetas principales -----------------------------------------------------
    @property
    def clientes(self) -> Path:
        return self.base / "Clientes"

    @property
    def resumenes(self) -> Path:
        return self.base / "Resúmenes"

    @property
    def entrada(self) -> Path:
        return self.base / "Descargas manuales"

    @property
    def sistema(self) -> Path:
        return self.base / "_Sistema"

    @property
    def bitacora(self) -> Path:
        return self.sistema / "Bitácora"

    @property
    def estado(self) -> Path:
        return self.sistema / "Estado"

    def diagnostico(self, fecha: datetime) -> Path:
        return self.sistema / "Diagnóstico" / f"{fecha:%Y%m%d}"

    # -- archivos de estado -----------------------------------------------------
    @property
    def ultimo_estado(self) -> Path:
        return self.estado / "ultimo_estado.json"

    @property
    def historial(self) -> Path:
        return self.resumenes / "Historial de revisiones.csv"

    @property
    def huellas(self) -> Path:
        return self.estado / "huellas.json"

    @property
    def candado(self) -> Path:
        return self.estado / "corrida_en_curso.json"

    def registro_dia(self, fecha: datetime) -> Path:
        return self.estado / "descargas_del_dia" / f"{fecha:%Y%m%d}.json"

    def resumen_excel(self, fecha: datetime) -> Path:
        return self.resumenes / f"{fecha:%Y}" / carpeta_mes(fecha) / f"Resumen SAT {fecha_txt(fecha)}.xlsx"

    # -- clientes ---------------------------------------------------------------
    def cliente(self, cli: dict, crear=True) -> Path:
        """Carpeta del cliente. Si ya existe una con su RFC (aunque el nombre haya cambiado), se usa esa."""
        rfc = cli["rfc"].upper()
        nombre = limpiar(cli.get("nombre", ""), 50)
        destino = self.clientes / (f"{rfc} - {nombre}" if nombre else rfc)
        if not destino.exists() and self.clientes.exists():
            for d in self.clientes.iterdir():
                if d.is_dir() and (d.name.upper() == rfc or d.name.upper().startswith(rfc + " ")):
                    return d
        if crear:
            destino.mkdir(parents=True, exist_ok=True)
        return destino

    def carpeta_documento(self, cli: dict, tipo: str, fecha: datetime) -> Path:
        return self.cliente(cli) / CARPETA_DOC[tipo] / f"{fecha:%Y}" / carpeta_mes(fecha)

    def pdf_fechado(self, cli: dict, tipo: str, fecha: datetime) -> Path:
        return self.carpeta_documento(cli, tipo, fecha) / f"{tipo} {cli['rfc'].upper()} {fecha_txt(fecha)}.pdf"

    def vigente(self, cli: dict, tipo: str, crear=True) -> Path:
        return self.cliente(cli, crear) / f"{tipo} VIGENTE - {cli['rfc'].upper()}.pdf"

    def hay_del_mes(self, cli: dict, tipo: str, fecha: datetime) -> bool:
        d = self.carpeta_documento(cli, tipo, fecha)
        return d.exists() and any(p.suffix.lower() == ".pdf" for p in d.iterdir())


# ----------------------------------------------------------------------------- JSON pequeños
def leer_json(ruta: Path, defecto=None):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {} if defecto is None else defecto


def escribir_json(ruta: Path, datos):
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_suffix(ruta.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
    os.replace(tmp, ruta)


# ----------------------------------------------------------------------------- corrida en curso
VIGENCIA_CANDADO_MIN = 60


def candado_activo(R: Rutas):
    """Datos de la corrida en curso, o None si no hay (o si dejó de dar señales hace más de 60 min)."""
    c = leer_json(R.candado)
    if not c:
        return None
    try:
        if time.time() - R.candado.stat().st_mtime > VIGENCIA_CANDADO_MIN * 60:
            return None
    except OSError:
        return None
    return c


def tomar_candado(R: Rutas, modo: str):
    escribir_json(R.candado, {"pid": os.getpid(), "modo": modo, "inicio": datetime.now().isoformat(),
                              "cliente": "", "avance": ""})


def latido(R: Rutas, **datos):
    try:
        c = leer_json(R.candado)
        if c.get("pid") == os.getpid():
            c.update(datos)
            escribir_json(R.candado, c)
    except Exception:
        pass


def soltar_candado(R: Rutas):
    try:
        if leer_json(R.candado).get("pid") == os.getpid():
            R.candado.unlink()
    except OSError:
        pass
