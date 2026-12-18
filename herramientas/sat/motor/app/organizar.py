# -*- coding: utf-8 -*-
"""Paso único a la organización v2.0 de «SAT Diario» (ver rutas.py).

Reglas: solo MUEVE (nunca borra archivos). Si en el destino ya hay un archivo con el mismo nombre,
no lo encima: el que sobra va a _Sistema\\Migración\\sobrantes con su ruta original. Si un archivo
está abierto (Excel, visor de PDF), se deja donde está y se reintenta en la siguiente corrida.
Al final solo se quitan carpetas que quedaron VACÍAS. Se puede correr las veces que sea.
"""
import os
import re
import shutil
from datetime import datetime
from pathlib import Path

import rutas

RE_CLIENTE = re.compile(r"^(" + rutas.RFC_PAT + r")(?:\s+-\s+.*)?$")
RE_FECHADO = re.compile(r"^(" + rutas.RFC_PAT + r")_(CSF|32D)_(\d{8})(?:_\d+)?\.pdf$", re.I)
RE_VIGENTE = re.compile(r"^(" + rutas.RFC_PAT + r")_(CSF|32D)_VIGENTE\.pdf$", re.I)
RE_RESUMEN = re.compile(r"^Resumen_SAT_(\d{8})(_\d{4})?\.xlsx$", re.I)
VIEJAS = ("_Resumen", "_Bitacora", "_Diagnostico", "_Entrada")


class Migracion:
    def __init__(self, salida: Path):
        self.R = rutas.Rutas(salida)
        self.base = Path(salida)
        self.movidos = 0
        self.sobrantes = 0
        self.ocupados = []
        self.hoy = {}          # descargas de hoy halladas (para no repetirlas en la siguiente corrida)

    # -- utilidades ---------------------------------------------------------------
    def _mover(self, origen: Path, destino: Path) -> bool:
        try:
            destino.parent.mkdir(parents=True, exist_ok=True)
            if destino.exists():          # no se encima: el que sobra se aparta (no se borra)
                rel = origen.relative_to(self.base)
                sobra = self.R.sistema / "Migración" / "sobrantes" / rel
                n = 1
                while sobra.exists():
                    sobra = sobra.with_name(f"{origen.stem} ({n}){origen.suffix}")
                    n += 1
                sobra.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(origen), str(sobra))
                self.sobrantes += 1
                return False
            shutil.move(str(origen), str(destino))
            self.movidos += 1
            return True
        except PermissionError:
            self.ocupados.append(str(origen.relative_to(self.base)))
        except OSError as e:
            self.ocupados.append(f"{origen.relative_to(self.base)} ({e.__class__.__name__})")
        return False

    def _mover_contenido(self, origen: Path, destino: Path):
        """Mueve todo lo que hay dentro de 'origen' a 'destino', conservando subcarpetas."""
        for p in sorted(origen.rglob("*"), key=lambda x: len(x.parts), reverse=True):
            if p.is_file():
                self._mover(p, destino / p.relative_to(origen))

    @staticmethod
    def _quitar_vacias(carpeta: Path):
        if not carpeta.exists():
            return
        for d in sorted((p for p in carpeta.rglob("*") if p.is_dir()), key=lambda x: len(x.parts), reverse=True):
            try:
                d.rmdir()          # solo funciona si está vacía
            except OSError:
                pass
        try:
            carpeta.rmdir()
        except OSError:
            pass

    # -- pasos ----------------------------------------------------------------------
    def clientes(self):
        for d in sorted(self.base.iterdir()):
            m = RE_CLIENTE.match(d.name)
            if not d.is_dir() or not m:
                continue
            rfc = m.group(1).upper()
            nombre = d.name[len(m.group(1)):].lstrip(" -")
            cli = {"rfc": rfc, "nombre": nombre}
            destino_cli = self.R.cliente(cli)
            for p in sorted(x for x in d.rglob("*") if x.is_file() and x.suffix.lower() == ".pdf"):
                f = RE_FECHADO.match(p.name)
                v = RE_VIGENTE.match(p.name)
                if f and f.group(1).upper() == rfc:
                    tipo = f.group(2).upper()
                    fecha = datetime.strptime(f.group(3), "%Y%m%d")
                    destino = (destino_cli / rutas.CARPETA_DOC[tipo] / f"{fecha:%Y}" / rutas.carpeta_mes(fecha)
                               / f"{tipo} {rfc} {rutas.fecha_txt(fecha)}.pdf")
                    if self._mover(p, destino) and fecha.date() == datetime.now().date():
                        self.hoy.setdefault(rfc, {})[tipo] = str(destino)
                elif v and v.group(1).upper() == rfc:
                    tipo = v.group(2).upper()
                    self._mover(p, destino_cli / f"{tipo} VIGENTE - {rfc}.pdf")
            # lo demás que hubiera en la carpeta del cliente (archivos tuyos) se conserva en «Otros archivos»
            if any(x.is_file() for x in d.rglob("*")):
                self._mover_contenido(d, destino_cli / "Otros archivos")
            self._quitar_vacias(d)

    def resumenes(self):
        vieja = self.base / "_Resumen"
        if not vieja.is_dir():
            return
        for p in sorted(vieja.iterdir()):
            if not p.is_file():
                continue
            m = RE_RESUMEN.match(p.name)
            if m:
                fecha = datetime.strptime(m.group(1), "%Y%m%d")
                extra = (m.group(2) or "").replace("_", " ")
                destino = self.R.resumenes / f"{fecha:%Y}" / rutas.carpeta_mes(fecha) / \
                    f"Resumen SAT {rutas.fecha_txt(fecha)}{extra}.xlsx"
            elif p.name.lower() == "historial.csv":
                destino = self.R.historial
            elif p.name.lower() == "ultimo_estado.json":
                destino = self.R.ultimo_estado
            else:
                destino = self.R.resumenes / "Otros archivos" / p.name
            self._mover(p, destino)
        self._mover_contenido(vieja, self.R.resumenes / "Otros archivos")
        self._quitar_vacias(vieja)

    def sistema(self):
        for vieja, nueva in (("_Bitacora", self.R.bitacora), ("_Diagnostico", self.R.sistema / "Diagnóstico")):
            d = self.base / vieja
            if d.is_dir():
                self._mover_contenido(d, nueva)
                self._quitar_vacias(d)
        d = self.base / "_Entrada"
        if d.is_dir():
            leeme = d / "LEEME.txt"
            if leeme.exists():
                destino = self.R.entrada / "LEEME.txt"
                if destino.exists():
                    self._mover(leeme, self.R.sistema / "Migración" / "LEEME_entrada_anterior.txt")
                else:
                    self._mover(leeme, destino)
            self._mover_contenido(d, self.R.entrada)
            self._quitar_vacias(d)

    def hace_falta(self) -> bool:
        if any((self.base / v).exists() for v in VIEJAS):
            return True
        return any(p.is_dir() and RE_CLIENTE.match(p.name) for p in self.base.iterdir())

    def ejecutar(self) -> list:
        """Regresa los mensajes para la bitácora (vacío si no había nada que mover)."""
        if not self.base.exists() or not self.hace_falta():
            return []
        self.sistema()
        self.resumenes()
        self.clientes()
        if self.hoy:
            reg = rutas.leer_json(self.R.registro_dia(datetime.now()))
            for rfc, docs in self.hoy.items():
                reg.setdefault(rfc, {}).update(docs)
            rutas.escribir_json(self.R.registro_dia(datetime.now()), reg)
        msgs = [f"Organización v2.0: {self.movidos} archivo(s) acomodados en Clientes, Resúmenes, "
                f"Descargas manuales y _Sistema."]
        if self.sobrantes:
            msgs.append(f"  {self.sobrantes} archivo(s) repetidos se apartaron en _Sistema\\Migración\\sobrantes "
                        f"(no se borró nada).")
        if self.ocupados:
            msgs.append(f"  {len(self.ocupados)} archivo(s) estaban abiertos y se acomodarán en la siguiente "
                        f"corrida: " + ", ".join(self.ocupados[:5]) + ("…" if len(self.ocupados) > 5 else ""))
        return msgs


def migrar(salida: Path) -> list:
    try:
        return Migracion(salida).ejecutar()
    except Exception as e:      # nunca debe impedir la descarga del día
        return [f"Organización v2.0: no se pudo terminar de acomodar ({e.__class__.__name__}: {str(e)[:120]}); "
                f"se reintenta en la siguiente corrida."]


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import comun
    for m in migrar(comun.carpeta_salida(comun.cargar_config())):
        print(m)
    os.system("pause") if os.name == "nt" else None
