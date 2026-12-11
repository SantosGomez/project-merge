# -*- coding: utf-8 -*-
"""
DelGrow® BusinessSolutions · Monitoreo SAT diario
Utilidades comunes: rutas, configuración, bitácora, clientes y resguardo de contraseñas.

Las contraseñas (de e.firma o CIEC) NUNCA se escriben en archivos: se guardan en el
Administrador de credenciales de Windows (cifrado DPAPI ligado a tu usuario de Windows).
"""
import json
import logging
import os
import re
import sys
from datetime import datetime
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
RAIZ = APP_DIR.parent
NOMBRE_APP = "DelGrowSAT"
SERVICIO_EFIRMA = "DelGrowSAT:efirma"
SERVICIO_CIEC = "DelGrowSAT:ciec"

RFC_RE = re.compile(r"^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$")


def expandir(ruta: str) -> Path:
    return Path(os.path.expandvars(os.path.expanduser(ruta)))


def datos_locales() -> Path:
    """Carpeta privada del usuario (no se sincroniza con OneDrive ni Drive)."""
    base = os.environ.get("LOCALAPPDATA") or str(Path.home() / ".local" / "share")
    d = Path(base) / NOMBRE_APP
    d.mkdir(parents=True, exist_ok=True)
    return d


# ----------------------------------------------------------------------------- config
CONFIG_DEFECTO = {
    "carpeta_salida": "%USERPROFILE%\\Documents\\SAT Diario",
    "carpeta_resguardo_efirma": "%LOCALAPPDATA%\\DelGrowSAT\\resguardo",
    "navegador": "msedge",
    "mostrar_navegador": False,
    "reintentos": 2,
    "espera_maxima_seg": 90,
    "espera_captcha_seg": 300,
    "dias_aviso_vencimiento_efirma": 30,
    "abrir_resumen_si_hay_alertas": True,
    "mostrar_ventana_al_terminar": True,
    "logo": "",
    "urls": {
        "csf": "https://wwwmat.sat.gob.mx/app/seg/faces/pages/lanzador.jsf?url=/operacion/43824/reimprime-tus-acuses-del-rfc&tipoLogeo=c&target=principal&hostServer=https://wwwmat.sat.gob.mx",
        "csf_directo": "https://rfcampc.siat.sat.gob.mx/PTSC/IdcSiat/IdcGeneraConstancia.jsf",
        "opinion_32d": "https://ptsc32d.clouda.sat.gob.mx/?/reporteOpinion32DContribuyente",
    },
}


def cargar_config() -> dict:
    ruta = Path(os.environ["DELGROWSAT_CONFIG"]) if os.environ.get("DELGROWSAT_CONFIG") else APP_DIR / "config.json"
    cfg = json.loads(json.dumps(CONFIG_DEFECTO))
    if ruta.exists():
        with open(ruta, encoding="utf-8") as f:
            usuario = json.load(f)
        urls = usuario.pop("urls", {}) or {}
        cfg.update({k: v for k, v in usuario.items() if not k.startswith("_")})
        cfg["urls"].update(urls)
    # Variables de entorno para pruebas / casos especiales
    if os.environ.get("DELGROWSAT_SALIDA"):
        cfg["carpeta_salida"] = os.environ["DELGROWSAT_SALIDA"]
    return cfg


def carpeta_salida(cfg) -> Path:
    d = expandir(cfg["carpeta_salida"])
    d.mkdir(parents=True, exist_ok=True)
    return d


def carpeta_resguardo(cfg) -> Path:
    d = expandir(cfg["carpeta_resguardo_efirma"])
    d.mkdir(parents=True, exist_ok=True)
    return d


# ----------------------------------------------------------------------------- bitácora
def configurar_bitacora(cfg, nombre="ejecucion") -> logging.Logger:
    hoy = datetime.now()
    d = carpeta_salida(cfg) / "_Bitacora"
    d.mkdir(parents=True, exist_ok=True)
    archivo = d / f"{nombre}_{hoy:%Y%m%d}.log"
    log = logging.getLogger(NOMBRE_APP)
    log.setLevel(logging.INFO)
    log.handlers.clear()
    fmt = logging.Formatter("%(asctime)s  %(levelname)-7s %(message)s", "%d/%m/%Y %H:%M:%S")
    fh = logging.FileHandler(archivo, encoding="utf-8")
    fh.setFormatter(fmt)
    log.addHandler(fh)
    ch = logging.StreamHandler(sys.stdout)
    ch.setFormatter(logging.Formatter("%(asctime)s  %(message)s", "%H:%M:%S"))
    log.addHandler(ch)
    return log


# ----------------------------------------------------------------------------- clientes
def ruta_clientes() -> Path:
    if os.environ.get("DELGROWSAT_CLIENTES"):
        return Path(os.environ["DELGROWSAT_CLIENTES"])
    return datos_locales() / "clientes.json"


def cargar_clientes() -> list:
    ruta = ruta_clientes()
    if not ruta.exists():
        return []
    with open(ruta, encoding="utf-8") as f:
        return json.load(f).get("clientes", [])


def guardar_clientes(clientes: list) -> None:
    ruta = ruta_clientes()
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump({"clientes": clientes}, f, ensure_ascii=False, indent=2)
    os.replace(tmp, ruta)


def limpiar_nombre_archivo(texto: str, maximo=60) -> str:
    texto = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", texto or "")
    texto = re.sub(r"\s+", " ", texto).strip().rstrip(".")
    return texto[:maximo].strip()


# ----------------------------------------------------------------------------- contraseñas
def _keyring():
    import keyring  # Administrador de credenciales de Windows
    return keyring


def guardar_contrasena(servicio: str, rfc: str, contrasena: str) -> None:
    _keyring().set_password(servicio, rfc.upper(), contrasena)


def leer_contrasena(servicio: str, rfc: str):
    return _keyring().get_password(servicio, rfc.upper())


def borrar_contrasena(servicio: str, rfc: str) -> None:
    try:
        _keyring().delete_password(servicio, rfc.upper())
    except Exception:
        pass


# ----------------------------------------------------------------------------- avisos
def ventana_aviso(titulo: str, texto: str, alerta=True) -> None:
    """Ventana emergente de Windows (siempre al frente). En otros sistemas, imprime."""
    try:
        import ctypes
        icono = 0x30 if alerta else 0x40          # advertencia / información
        ctypes.windll.user32.MessageBoxW(0, texto, titulo, icono | 0x40000 | 0x10000)  # topmost + foreground
    except Exception:
        print(f"\n[{titulo}]\n{texto}\n")
