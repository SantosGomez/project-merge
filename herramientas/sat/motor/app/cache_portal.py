# -*- coding: utf-8 -*-
"""Copia local de los archivos fijos de las páginas de acceso del SAT (scripts, estilos, fuentes e imágenes).

Por qué existe (v1.8):
  El servidor de acceso de la Opinión 32-D (loginda.siat.sat.gob.mx) limita cuántas solicitudes acepta
  seguidas de una misma conexión de internet. Cada página de acceso pide ~35 archivos fijos y el programa,
  al vigilar las descargas, deja al navegador sin caché, así que cada entrada pedía ~70 archivos: el SAT
  cortaba la conexión a media página (se quedaba cargando) y luego dejaba de contestar varios minutos.
  Una persona no lo nota porque su navegador ya tiene esos archivos guardados.

  Con esta copia local, el navegador del programa toma esos archivos del disco y al SAT solo le pide las
  páginas de acceso (unas 6 solicitudes por cliente), igual que el navegador de una persona.
"""
import base64
import os
import time
from pathlib import Path
from urllib.parse import urlsplit

TIPOS = {
    ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
    ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
    ".ttf": "font/ttf", ".otf": "font/otf", ".eot": "application/vnd.ms-fontobject",
}
CODIGO = (".js", ".css")                       # los que sí hacen falta para entrar
PREFIJOS = ("/nidp/x509SAT/", "/nidp/gobmx/")  # solo archivos fijos de la plantilla de acceso del SAT
HOSTS_DEFECTO = ("loginda.siat.sat.gob.mx", "login.siat.sat.gob.mx")
VIGENCIA_DIAS = 20

# Lo que piden las páginas de acceso con e.firma/contraseña de loginda (verificado en noviembre 2026)
ARCHIVOS_ACCESO = [
    "/nidp/x509SAT/js/sat/libs.min.js", "/nidp/x509SAT/js/sjcl/sjcl.js", "/nidp/x509SAT/js/sjcl/sha1.js",
    "/nidp/x509SAT/js/jsrsasign/ext/jsbn.js", "/nidp/x509SAT/js/jsrsasign/ext/jsbn2.js",
    "/nidp/x509SAT/js/jsrsasign/ext/rsa.js", "/nidp/x509SAT/js/jsrsasign/ext/rsa2.js",
    "/nidp/x509SAT/js/jsrsasign/ext/base64.js", "/nidp/x509SAT/js/jsrsasign/crypto-1.1.min.js",
    "/nidp/x509SAT/js/jsrsasign/asn1hex-1.1.min.js", "/nidp/x509SAT/js/jsrsasign/rsasign-1.2.min.js",
    "/nidp/x509SAT/js/jsrsasign/x509-1.1.min.js", "/nidp/x509SAT/js/cryptoJS/rollups/pbkdf2.js",
    "/nidp/x509SAT/js/cryptoJS/rollups/tripledes.js", "/nidp/x509SAT/js/cryptoJS/rollups/aes.js",
    "/nidp/x509SAT/js/cryptoJS/rollups/rc2.js", "/nidp/x509SAT/js/asn1/asn1.js",
    "/nidp/x509SAT/js/asn1/base64.js", "/nidp/x509SAT/js/asn1/hex.js",
    "/nidp/x509SAT/js/jquery/jquery-1.6.4.min.js",
    "/nidp/gobmx/assets/scripts/respond.min.js", "/nidp/gobmx/assets/scripts/jquery.min.js",
    "/nidp/gobmx/assets/scripts/ie8.js", "/nidp/gobmx/assets/scripts/gobmx.js",
    "/nidp/gobmx/assets/scripts/main.js", "/nidp/gobmx/assets/scripts/plugins.js",
    "/nidp/gobmx/assets/scripts/webfont.js", "/nidp/gobmx/assets/styles/main.css",
]


def _ext(ruta: str) -> str:
    return os.path.splitext(ruta.lower())[1]


class CachePortal:
    def __init__(self, carpeta: Path, hosts=HOSTS_DEFECTO, log=None):
        self.carpeta = Path(carpeta)
        self.hosts = {h.lower() for h in hosts}
        self.log = log
        self.servidos = self.descargados = self.omitidos = self.fallidos = 0

    # -- rutas -----------------------------------------------------------------
    def aplica(self, url: str) -> bool:
        try:
            p = urlsplit(url)
        except Exception:
            return False
        return ((p.hostname or "").lower() in self.hosts and p.path.startswith(PREFIJOS)
                and _ext(p.path) in TIPOS and ".." not in p.path)

    def local(self, url: str) -> Path:
        p = urlsplit(url)
        return self.carpeta / p.hostname.lower() / p.path.lstrip("/")

    @staticmethod
    def vigente(archivo: Path) -> bool:
        try:
            st = archivo.stat()
        except OSError:
            return False
        return st.st_size > 0 and (time.time() - st.st_mtime) < VIGENCIA_DIAS * 86400

    def guardar(self, archivo: Path, datos: bytes):
        try:
            archivo.parent.mkdir(parents=True, exist_ok=True)
            tmp = archivo.with_suffix(archivo.suffix + ".tmp")
            tmp.write_bytes(datos)
            os.replace(tmp, archivo)
        except OSError:
            pass

    def faltantes(self, host: str):
        return [r for r in ARCHIVOS_ACCESO if not self.vigente(self.local(f"https://{host}{r}"))]

    # -- en el navegador -------------------------------------------------------
    def instalar(self, context):
        context.route(self.aplica, self._ruta)
        context.on("requestfinished", self._al_terminar)

    def _al_terminar(self, req):
        """Lo que el navegador sí tuvo que pedir al SAT se guarda para la próxima vez."""
        try:
            if req.method != "GET" or not self.aplica(req.url) or _ext(urlsplit(req.url).path) not in CODIGO:
                return
            archivo = self.local(req.url)
            if archivo.exists():
                return
            resp = req.response()
            if resp is not None and resp.status == 200:
                cuerpo = resp.body()
                if cuerpo:
                    self.guardar(archivo, cuerpo)
                    self.descargados += 1
        except Exception:
            pass

    def _ruta(self, route):
        req = route.request
        if req.method != "GET":
            route.fallback()
            return
        archivo, ext = self.local(req.url), _ext(urlsplit(req.url).path)
        try:
            if archivo.exists() and archivo.stat().st_size > 0:
                self.servidos += 1
                route.fulfill(status=200, body=archivo.read_bytes(), content_type=TIPOS[ext],
                              headers={"cache-control": "max-age=86400"})
                return
            if ext not in CODIGO:
                # Fuentes e imágenes no se necesitan para entrar: no se le piden al SAT.
                self.omitidos += 1
                route.fulfill(status=200, body=b"", content_type=TIPOS[ext])
                return
            route.fallback()        # el navegador lo pide normalmente; al terminar se guarda copia
        except Exception:
            self.fallidos += 1
            try:
                route.fallback()
            except Exception:
                pass

    def resumen(self) -> str:
        return (f"archivos fijos del SAT: {self.servidos} de la copia local, {self.descargados} nuevos guardados, "
                f"{self.omitidos} fuentes/imágenes omitidas")


JS_TRAER = """async (ruta) => {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 12000);
    try {
        const r = await fetch(ruta, {cache: 'no-store', signal: c.signal});
        if (!r.ok) return r.status;
        const b = new Uint8Array(await r.arrayBuffer()); let s = '';
        for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
        return btoa(s);
    } catch (e) { return null; } finally { clearTimeout(t); }
}"""


class SinRespuesta(Exception):
    """El SAT dejó de contestar mientras se armaba la copia local."""


def precargar_en_navegador(context, cache: CachePortal, base: str, log, pausa: float = 3.0) -> int:
    """Arma la copia local con el propio navegador (valida el certificado del SAT como una persona),
    un archivo cada `pausa` segundos para no rebasar el límite del SAT. Regresa cuántos guardó.
    Lanza SinRespuesta si el SAT deja de contestar (dos archivos seguidos sin respuesta)."""
    base = base.rstrip("/")
    host = urlsplit(base).hostname or ""
    if host.lower() not in cache.hosts:
        return 0
    faltan = cache.faltantes(host)
    if not faltan:
        return 0
    log.info(f"   Copia local del acceso del SAT: faltan {len(faltan)} archivo(s); se descargan uno por uno "
             f"(~{int(len(faltan) * (pausa + 0.5))} s, solo esta vez).")
    page = context.new_page()
    guardados, seguidas = 0, 0
    try:
        try:   # una página del mismo servidor para pedir los demás archivos desde ahí
            page.goto(f"{base}{faltan[0]}", wait_until="load", timeout=20000)
        except Exception as e:
            raise SinRespuesta(f"no abrió {host} ({(str(e).splitlines() or [''])[0][:80]})")
        for ruta in faltan:
            archivo = cache.local(f"{base}{ruta}")
            if cache.vigente(archivo):        # p. ej. el primero, que guardó el navegador al abrirlo
                continue
            page.wait_for_timeout(int(pausa * 1000))
            r = page.evaluate(JS_TRAER, ruta)
            if isinstance(r, str) and r:
                cache.guardar(archivo, base64.b64decode(r))
                guardados += 1
                seguidas = 0
            elif isinstance(r, (int, float)):   # el SAT contestó con error (p. ej. 404): se omite
                log.warning(f"   {ruta.rsplit('/', 1)[-1]}: el SAT respondió {int(r)}; se omite.")
                seguidas = 0
            else:
                seguidas += 1
                if seguidas >= 2:
                    raise SinRespuesta("dos archivos seguidos sin respuesta")
    finally:
        try:
            page.close()
        except Exception:
            pass
    log.info(f"   Copia local lista: {len(faltan) - len(cache.faltantes(host))} de {len(faltan)} archivo(s).")
    return guardados
