# -*- coding: utf-8 -*-
"""
Automatización del portal del SAT con Playwright:
  · Acceso con e.firma (sin captcha) o con CIEC (el usuario escribe el captcha).
  · Descarga de la Constancia de Situación Fiscal y de la Opinión del cumplimiento 32-D.

Selectores verificados en las páginas de acceso del SAT (noviembre 2026):
  login.siat.sat.gob.mx / loginda.siat.sat.gob.mx →
    #buttonFiel (cambia a e.firma), #fileCertificate, #filePrivateKey, #privateKeyPassword,
    #rfc (se llena solo al cargar el .cer), #submit (Enviar);
    contraseña: #rfc, #password, #userCaptcha, #submit.
"""
import base64
import re
import time
from pathlib import Path
from urllib.parse import urlsplit

import lectura_pdf

SEL_LOGIN = "#buttonFiel, #privateKeyPassword, #userCaptcha, #fileCertificate"
TXT_GENERAR_CSF = re.compile(r"generar\s+constancia", re.I)
TXT_BOTONES_32D = re.compile(r"descargar|generar|obtener|consultar|imprimir|ver\s+opini", re.I)
TXT_CERRAR_AVISOS = re.compile(r"^\s*(cerrar|continuar|omitir|m[aá]s tarde|×|x)\s*$", re.I)
JVBERI = re.compile(rb"JVBERi0[A-Za-z0-9+/=\\\r\n]{800,}")

# fetch() dentro de la página con las cookies del navegador; devuelve el cuerpo en base64 (tope de 60 s).
JS_PEDIR_BASE64 = """async (u) => {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 60000);
    try {
        const r = await fetch(u, { credentials: 'include', signal: ctl.signal });
        const a = new Uint8Array(await r.arrayBuffer());
        let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
        return btoa(s);
    } finally { clearTimeout(t); }
}"""
RUTAS_PDF = re.compile(r"IdcGeneraConstancia|/IdcSiat/|ObtenerRespuestaCompletaPdf", re.I)


class ErrorAcceso(Exception):
    pass


class ErrorFlujo(Exception):
    pass


class ErrorPortal(ErrorFlujo):
    """El portal del SAT no está disponible (sin conexión, error 5xx o página que no carga).
    No es culpa de la e.firma: conviene esperar y reintentar más tarde."""


ERRORES_DE_RED = ("ERR_CONNECTION", "ERR_TIMED_OUT", "ERR_NAME_NOT_RESOLVED", "ERR_ADDRESS_UNREACHABLE",
                  "ERR_NETWORK", "ERR_INTERNET_DISCONNECTED", "ERR_EMPTY_RESPONSE", "ERR_HTTP2", "ERR_QUIC",
                  "ERR_SSL", "ERR_ABORTED", "ERR_TUNNEL")


def es_error_de_portal(texto: str) -> bool:
    t = texto or ""
    return any(e in t for e in ERRORES_DE_RED) or bool(re.search(r"HTTP 5\d\d|Internal Server Error|Service Unavailable"
                                                                    r"|Bad Gateway|Gateway Time-?out|no respondi[oó]|no carg[oó]", t, re.I))


def revisar_respuesta(page, que="el portal"):
    """Si el SAT devolvió una página de error (500, 502, 503…), lo reporta como falla del portal."""
    try:
        txt = (page.inner_text("body", timeout=3000) or "")[:400]
    except Exception:
        return
    m = re.search(r"HTTP\s*(5\d\d)|(Internal Server Error|Service Unavailable|Bad Gateway|Gateway Time-?out)", txt, re.I)
    if m:
        raise ErrorPortal(f"El SAT respondió con error {m.group(1) or m.group(2)} en {que}.")


# ----------------------------------------------------------------------------- captura de PDF
class CapturaPDF:
    """Junta cualquier PDF que aparezca: descarga, respuesta HTTP, ventana emergente,
    <embed>/<iframe> con data: o blob:, o PDF en base64 dentro de JSON/HTML."""

    def __init__(self, context, log):
        self.context = context
        self.log = log
        self.respuestas = []
        self.descargas = []
        self.de_ruta = []
        self.docs_pdf = []          # ventanas cuyo documento es un PDF (detectado por cabeceras)
        self.urls_pdf = set()
        self.vistos = set()
        # «Generar Constancia» es un envío (POST) que abre el PDF en otra ventana. Si el navegador lo
        # muestra en su visor, ya no entrega el archivo. Por eso esa solicitud la hace el propio
        # programa, guarda el PDF y se lo pasa intacto al navegador.
        context.route(RUTAS_PDF, self._ruta)
        # Solo solicitudes TERMINADAS: leer el cuerpo de una respuesta que sigue abierta (avisos,
        # chat o sondeos del portal) deja esperando para siempre.
        context.on("requestfinished", self._resp)
        context.on("response", self._cabeceras)
        context.on("page", self._nueva_pagina)
        for p in context.pages:
            self._nueva_pagina(p)

    def _nueva_pagina(self, page):
        page.on("download", lambda d: self.descargas.append(d))

    def _resp(self, solicitud):
        self.respuestas.append(solicitud)

    def _cabeceras(self, r):
        """Solo mira cabeceras (nunca el cuerpo): marca las ventanas que muestran un PDF."""
        try:
            if r.request.resource_type == "document" and "pdf" in (r.headers.get("content-type") or "").lower():
                self.docs_pdf.append(r.request)
                self.urls_pdf.add(r.url)
                self.log.info(f"   El SAT abrió un PDF en una ventana ({r.request.method} {_sin_query(r.url)}).")
        except Exception:
            pass

    def _ruta(self, route):
        req = route.request
        if req.method != "POST":
            route.fallback()
            return
        try:
            resp = route.fetch(timeout=120000)
            body = resp.body()
            pdf = self._extraer(body)
            if pdf:
                self.de_ruta.append((pdf, f"envío {req.url[:70]}"))
                self.log.info(f"   PDF tomado del envío al SAT ({_sin_query(req.url)}).")
            route.fulfill(response=resp, body=body)
        except Exception:
            try:
                route.fallback()
            except Exception:
                pass

    def limpiar(self):
        self.respuestas.clear()
        self.descargas.clear()
        self.de_ruta.clear()

    # -- fuentes ---------------------------------------------------------------
    @staticmethod
    def _extraer(body: bytes):
        if not body:
            return None
        if body[:5] == b"%PDF-":
            return body
        i = body.find(b"%PDF-")
        if 0 <= i < 1024:
            return body[i:]
        m = JVBERI.search(body)
        if m:
            b64 = m.group(0).replace(b"\\/", b"/").replace(b"\\n", b"").replace(b"\\r", b"")
            b64 = re.sub(rb"[\s\\]", b"", b64)
            try:
                pdf = base64.b64decode(b64 + b"=" * (-len(b64) % 4))
                if pdf[:5] == b"%PDF-":
                    return pdf
            except Exception:
                pass
        return None

    def _de_respuestas(self):
        pend, self.respuestas = self.respuestas, []
        for solicitud in pend:
            try:
                if solicitud.resource_type in ("image", "stylesheet", "font", "script", "media", "document"):
                    continue
                r = solicitud.response()
                if r is None:
                    continue
                ct = (r.headers.get("content-type") or "").lower()
                cd = (r.headers.get("content-disposition") or "").lower()
                url = r.url.lower()
                if not ("pdf" in ct or "octet" in ct or "json" in ct or "text/plain" in ct or "html" in ct
                        or url.endswith(".pdf") or "attachment" in cd):
                    continue
                if r.status >= 300:
                    continue
                body = r.body()
                if len(body) > 25_000_000:
                    continue
                pdf = self._extraer(body)
                if pdf:
                    yield pdf, f"respuesta {r.url[:80]}"
            except Exception:
                continue

    def _de_descargas(self):
        pend, self.descargas = self.descargas, []
        for d in pend:
            try:
                ruta = d.path()
                if ruta:
                    data = Path(ruta).read_bytes()
                    pdf = self._extraer(data)
                    if pdf:
                        yield pdf, f"descarga {d.suggested_filename}"
            except Exception:
                continue

    def _de_ventanas_pdf(self):
        pend, self.docs_pdf = self.docs_pdf, []
        for req in pend:
            try:
                if req.method == "POST":
                    r = self.context.request.post(req.url, data=req.post_data_buffer, timeout=60000, headers={
                        "Content-Type": req.headers.get("content-type", "application/x-www-form-urlencoded")})
                else:
                    r = self.context.request.get(req.url, timeout=60000)
                pdf = self._extraer(r.body())
                if pdf:
                    yield pdf, f"ventana {req.method} {_sin_query(req.url)}"
                    continue
            except Exception:
                # El servidor de la constancia usa una llave DH que el OpenSSL de Playwright rechaza
                # («dh key too small»); el navegador sí la acepta, así que se pide desde una página.
                pass
            if req.method == "GET":
                pdf = self._pedir_desde_navegador(req.url)
                if pdf:
                    yield pdf, f"ventana GET desde el navegador {_sin_query(req.url)}"

    def _pedir_desde_navegador(self, url: str):
        """Pide `url` con fetch() dentro de una página del mismo origen (usa el TLS y las cookies del navegador)."""
        partes = urlsplit(url)
        origen = f"{partes.scheme}://{partes.netloc}"
        for page in reversed(self.context.pages):
            # El visor de PDF no responde a evaluate(): solo se usan las páginas normales del portal.
            if page.url in self.urls_pdf:
                continue
            for fr in page.frames:
                if not fr.url.startswith(origen):
                    continue
                try:
                    b64 = fr.evaluate(JS_PEDIR_BASE64, url)
                    pdf = self._extraer(base64.b64decode(b64 or ""))
                    if pdf:
                        return pdf
                    self.log.info(f"   La constancia pedida desde el navegador no trajo un PDF ({_sin_query(fr.url)}).")
                except Exception as e:
                    self.log.warning(f"   No se pudo pedir la constancia desde el navegador: {str(e).splitlines()[0][:200]}")
                return None
        self.log.info(f"   No hay una página abierta de {origen} para pedir la constancia desde el navegador.")
        return None

    def _de_paginas(self):
        js = """() => Array.from(document.querySelectorAll('embed,iframe,object,a[href^="blob:"],a[href^="data:application/pdf"]'))
                 .map(e => e.src || e.data || e.href || '').filter(s => s && !s.startsWith('about:'))"""
        js_blob = """async (u) => { const r = await fetch(u); const a = new Uint8Array(await r.arrayBuffer());
                     let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
                     return btoa(s); }"""
        for page in list(self.context.pages):
            # Las ventanas que muestran un PDF en el visor no se revisan: el visor no responde.
            if page.url in self.urls_pdf:
                continue
            for fr in page.frames:
                if not fr.url.startswith("http"):
                    continue
                try:
                    fuentes = fr.evaluate(js)
                except Exception:
                    continue
                for src in fuentes:
                    if src in self.vistos:
                        continue
                    self.vistos.add(src)
                    try:
                        if src.startswith("data:") and "base64," in src:
                            pdf = self._extraer(base64.b64decode(src.split("base64,", 1)[1]))
                        elif src.startswith("blob:"):
                            pdf = self._extraer(base64.b64decode(fr.evaluate(js_blob, src)))
                        elif src.startswith("http") and "pdf" in src.lower():
                            pdf = self._extraer(self.context.request.get(src, timeout=60000).body())
                        else:
                            pdf = None
                        if pdf:
                            yield pdf, f"incrustado {src[:60]}"
                    except Exception:
                        continue

    def esperar(self, tipo: str, rfc: str, segundos: float):
        """Espera hasta `segundos` un PDF del tipo ('CSF' o '32D') que corresponda al RFC."""
        inicio = time.time()
        limite = inicio + segundos
        aviso = inicio + 30
        otro_rfc = None
        while time.time() < limite:
            pend_ruta, self.de_ruta = self.de_ruta, []
            if time.time() >= aviso:
                self.log.info(f"   … sigue esperando el PDF ({int(time.time() - inicio)} s)")
                aviso = time.time() + 30
            for gen in (iter(pend_ruta), self._de_descargas(), self._de_ventanas_pdf(),
                        self._de_respuestas(), self._de_paginas()):
                for pdf, origen in gen:
                    t, txt = lectura_pdf.identificar(pdf)
                    if t != tipo:
                        continue
                    if rfc and rfc.upper() not in txt.upper():
                        otro_rfc = origen
                        self.log.warning(f"   PDF {tipo} encontrado ({origen}) pero no menciona el RFC {rfc}")
                        continue
                    self.log.info(f"   PDF {tipo} capturado ({origen}, {len(pdf):,} bytes)")
                    return pdf, txt
            _pausa(self.context, 700)
        if otro_rfc:
            raise ErrorFlujo(f"El SAT entregó un PDF de {tipo} que no corresponde al RFC {rfc}.")
        return None, ""


def _pausa(context, ms):
    try:
        (context.pages[-1] if context.pages else None).wait_for_timeout(ms)
    except Exception:
        time.sleep(ms / 1000)


# ----------------------------------------------------------------------------- utilidades de página
def en_login(page):
    """True = sigue en la página de inicio de sesión; False = ya salió; None = navegando (no se sabe)."""
    try:
        if "/nidp/" in page.url and page.locator(SEL_LOGIN).count() > 0:
            return True
        return page.locator("#privateKeyPassword:visible, #userCaptcha:visible").count() > 0
    except Exception:
        return None


def _mensaje_error(page) -> str:
    try:
        loc = page.locator(".alert-danger:visible, .alert-error:visible, #msgError:visible, .error:visible, "
                           "#divError:visible, .modal.in .modal-body:visible, .modal.show .modal-body:visible")
        textos = [t.strip() for t in loc.all_inner_texts() if t.strip()]
        return " | ".join(textos)[:300]
    except Exception:
        return ""


def buscar_clicable(context, patron, segundos=30, cerrar_avisos=True):
    """Busca en todas las ventanas y marcos un botón/enlace cuyo texto coincida."""
    limite = time.time() + segundos
    intento = 0
    while time.time() < limite:
        for page in list(context.pages):
            for fr in page.frames:
                for rol in ("button", "link"):
                    try:
                        loc = fr.get_by_role(rol, name=patron)
                        n = loc.count()
                        for i in range(n):
                            el = loc.nth(i)
                            if el.is_visible():
                                return page, el
                    except Exception:
                        continue
                try:
                    loc = fr.locator("input[type=button], input[type=submit]")
                    for i in range(loc.count()):
                        el = loc.nth(i)
                        if patron.search(el.get_attribute("value") or "") and el.is_visible():
                            return page, el
                except Exception:
                    pass
        intento += 1
        if cerrar_avisos and intento % 6 == 0:
            cerrar_avisos_emergentes(context)
        _pausa(context, 800)
    return None, None


def cerrar_avisos_emergentes(context):
    """Cierra avisos del portal (actualiza medios de contacto, buzón, etc.) que tapan la pantalla."""
    for page in list(context.pages):
        try:
            loc = page.locator(".modal:visible button, .modal:visible a, [role=dialog]:visible button")
            for i in range(loc.count()):
                el = loc.nth(i)
                if TXT_CERRAR_AVISOS.match(el.inner_text() or "") and el.is_visible():
                    el.click(timeout=3000)
        except Exception:
            continue


# ----------------------------------------------------------------------------- acceso
def _param(url: str, nombre: str) -> str:
    from urllib.parse import parse_qs, urlparse
    return (parse_qs(urlparse(url).query).get(nombre) or [""])[0]


def _con_param(url: str, nombre: str, valor: str) -> str:
    from urllib.parse import quote
    return url + ("&" if "?" in url else "?") + f"{nombre}={quote(valor, safe='')}"


def _esperar_carga(page, extra_ms=2000):
    """La página del SAT conecta sus funciones a los campos al terminar de cargar: hay que esperarla."""
    try:
        page.wait_for_load_state("load", timeout=30000)
    except Exception:
        pass
    page.wait_for_timeout(extra_ms)


JS_ARCHIVOS_LISTOS = """() => { const v = id => ((document.getElementById(id) || {}).value || '').trim();
    return v('txtCertificate').length > 0 && v('txtPrivateKey').length > 0 && v('rfc').length >= 12; }"""


JS_LIBRERIAS_EFIRMA = "() => typeof window.X509 !== 'undefined' && typeof window.firmar === 'function'"


def acceder_efirma(page, cer: Path, key: Path, contrasena: str, rfc: str, espera: int, log):
    try:
        page.wait_for_selector("#buttonFiel, #privateKeyPassword", state="attached", timeout=espera * 1000)
    except Exception:
        revisar_respuesta(page, "el acceso con e.firma")
        raise ErrorPortal(f"La página de acceso con e.firma del SAT no cargó en {espera} s.")
    _esperar_carga(page, 500)
    if not page.locator("#privateKeyPassword").first.is_visible():
        destino = _param(page.url, "target")
        page.click("#buttonFiel")
        try:
            page.wait_for_selector("#privateKeyPassword", state="visible", timeout=espera * 1000)
        except Exception:
            revisar_respuesta(page, "el acceso con e.firma")
            raise ErrorPortal(f"La página de e.firma del SAT se quedó a medio cargar {espera} s "
                              f"(su servidor de acceso dejó de contestar).")
        # En el acceso de la Constancia, al cambiar a e.firma el SAT pierde el destino (target) y,
        # tras entrar, ya no regresa al servicio. Se vuelve a abrir el formulario conservándolo.
        if destino and not _param(page.url, "target"):
            _conservar_destino(page, destino, log)
    _esperar_carga(page)
    # Las librerías que leen el certificado (jsrsasign) son varias; si el SAT está lento llegan tarde
    # y la página "acepta" los archivos pero nunca llena el RFC.
    try:
        page.wait_for_function(JS_LIBRERIAS_EFIRMA, timeout=20000)
    except Exception:
        log.warning("   Las librerías de la e.firma del SAT tardan en cargar; se intenta de todos modos.")

    # Cargar .cer y .key y confirmar que la página los tomó (nombre de archivo y RFC visibles)
    for intento in range(1, 4):
        if intento > 1:      # vaciar primero: si el archivo es el mismo, el navegador no avisa del cambio
            page.set_input_files("#fileCertificate", [])
            page.set_input_files("#filePrivateKey", [])
        page.set_input_files("#fileCertificate", str(cer))
        page.wait_for_timeout(700)
        page.set_input_files("#filePrivateKey", str(key))
        try:
            page.wait_for_function(JS_ARCHIVOS_LISTOS, timeout=10000 + 5000 * intento)
            break
        except Exception:
            log.warning(f"   El portal aún no tomó los archivos de la e.firma (intento {intento}); se reintenta.")
            page.wait_for_timeout(2500)
    else:
        revisar_respuesta(page, "el acceso con e.firma")
        raise ErrorPortal("El portal no cargó el .cer/.key de la e.firma (la página del SAT no respondió).")
    rfc_pantalla = page.input_value("#rfc").strip().upper()
    log.info(f"   e.firma cargada en el portal (RFC {rfc_pantalla}); enviando…")
    if rfc and rfc_pantalla != rfc.upper():
        log.warning(f"   El portal leyó el RFC {rfc_pantalla} del certificado (registrado: {rfc})")

    # La lectura de la llave es asíncrona: pausa, y contraseña tecleada como lo haría una persona
    page.wait_for_timeout(1500)
    campo = page.locator("#privateKeyPassword")
    campo.click()
    campo.fill("")
    campo.press_sequentially(contrasena, delay=70)
    page.wait_for_timeout(600)
    # Enviar: el SAT tarda en redirigir después de firmar; no se espera la navegación en el clic
    # (antes eso provocaba "Locator.click: Timeout" aunque el acceso sí se había logrado).
    try:
        page.locator("#submit").click(timeout=20000, no_wait_after=True)
    except Exception as e:
        log.warning(f"   Aviso al presionar Enviar ({str(e).splitlines()[0][:80]}); se verifica si entró.")
    _esperar_salida_login(page, espera, log)
    try:
        page.wait_for_load_state("load", timeout=30000)
    except Exception:
        pass
    log.info(f"   Acceso correcto → {_sin_query(page.url)}")


def _host(url: str) -> str:
    try:
        return (urlsplit(url).hostname or "").lower()
    except Exception:
        return ""


def _quien_fallo(fallidas, cfg) -> str:
    """Nombre legible del servidor del SAT que no contestó."""
    docs = [h for h, t in fallidas if h and t == "document"] or [h for h, _ in fallidas if h]
    host = docs[-1] if docs else _host(cfg["urls"]["opinion_32d"])
    if host.startswith("loginda."):
        return f"el servidor de acceso del SAT ({host})"
    if host == _host(cfg["urls"]["opinion_32d"]):
        return f"el portal de la Opinión 32-D ({host})"
    return f"el SAT ({host})"


def _sin_query(url: str) -> str:
    return url.split("?")[0].split("#")[0][:120]


def _conservar_destino(page, destino: str, log):
    """Reabre el formulario de e.firma con el destino del servicio. Se navega desde la propia
    página (como un clic), porque abrir la dirección directa devuelve una página en blanco."""
    url = _con_param(page.url, "target", destino)
    log.info("   Se conserva el destino del servicio al cambiar a e.firma.")
    try:
        page.evaluate("u => { window.location.assign(u); }", url)
    except Exception:
        pass     # la página empieza a navegar
    try:
        page.wait_for_url(lambda u: "target=" in u, timeout=25000)      # que ya sea la página nueva
        page.wait_for_load_state("domcontentloaded", timeout=25000)
        page.wait_for_selector("#privateKeyPassword", state="visible", timeout=25000)
        return
    except Exception:
        log.warning("   El formulario con destino no abrió; se continúa con el acceso normal.")
    try:
        page.go_back(wait_until="load", timeout=30000)
        page.wait_for_selector("#privateKeyPassword", state="visible", timeout=25000)
    except Exception:
        raise ErrorFlujo("No se pudo abrir el formulario de e.firma del SAT.")


def acceder_ciec(page, rfc: str, contrasena: str, espera_captcha: int, log):
    """Llena RFC y contraseña; la persona escribe el captcha y presiona Enviar."""
    page.wait_for_selector("#userCaptcha, #contrasena, #buttonFiel", state="attached", timeout=60000)
    if page.locator("#userCaptcha").count() == 0 and page.locator("#contrasena").count():
        page.click("#contrasena")
        page.wait_for_selector("#userCaptcha", timeout=30000)
    aviso = ("DelGrow · Escribe el CAPTCHA y presiona ENVIAR (RFC " + rfc + "). "
             "El programa continúa solo después del acceso.")
    log.info(f"   Esperando captcha de {rfc} (hasta {espera_captcha // 60} min)…")
    limite = time.time() + espera_captcha
    while time.time() < limite:
        try:
            if page.locator("#userCaptcha").count() and page.locator("#password").count():
                if not page.input_value("#password"):
                    page.fill("#rfc", rfc)
                    page.fill("#password", contrasena)
                    page.evaluate("""(t) => { if (document.getElementById('dg-aviso')) return;
                        const d = document.createElement('div'); d.id = 'dg-aviso'; d.textContent = t;
                        d.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;padding:14px;'
                          + 'background:#111E30;color:#fff;font:bold 16px Arial;text-align:center;border-bottom:4px solid #5ABBF1';
                        document.body.appendChild(d); }""", aviso)
                    page.bring_to_front()
                    page.focus("#userCaptcha")
            elif en_login(page) is False:
                return
        except Exception:
            pass  # la página está navegando
        page.wait_for_timeout(800)
    raise ErrorAcceso("No se capturó el captcha a tiempo.")


def _esperar_salida_login(page, espera, log):
    limite = time.time() + espera
    while time.time() < limite:
        page.wait_for_timeout(1000)
        try:
            estado = en_login(page)
            if estado is False:
                return
            if estado is None:
                continue
            err = _mensaje_error(page)
            if err:
                raise ErrorAcceso(f"El SAT rechazó el acceso: {err}")
        except ErrorAcceso:
            raise
        except Exception:
            continue  # navegando
    raise ErrorAcceso("El acceso con e.firma no concluyó (la página de inicio de sesión no avanzó).")


# ----------------------------------------------------------------------------- documentos
def obtener_csf(context, cliente, credencial, cfg, log, diag=None):
    rfc = cliente["rfc"]
    espera = int(cfg["espera_maxima_seg"])
    captura = CapturaPDF(context, log)
    page = context.new_page()
    page.goto(cfg["urls"]["csf"], wait_until="domcontentloaded", timeout=espera * 1000)
    _acceder(page, cliente, credencial, cfg, log)

    log.info("   Buscando el botón «Generar Constancia»…")
    _, boton = buscar_clicable(context, TXT_GENERAR_CSF, segundos=30)
    if boton is None:
        pdf, txt = captura.esperar("CSF", rfc, 3)      # ¿el PDF ya llegó solo?
        if pdf:
            return pdf, txt
        if diag:
            diag("despues_del_acceso")
        # Con la sesión ya abierta, se vuelve a entrar por el lanzador del servicio
        log.info(f"   No apareció «Generar Constancia» en {_sin_query(page.url)}; se reabre el servicio con la sesión activa.")
        page.goto(cfg["urls"]["csf"], wait_until="domcontentloaded", timeout=espera * 1000)
        _esperar_carga(page, 1500)
        if en_login(page):
            _acceder(page, cliente, credencial, cfg, log)
        _, boton = buscar_clicable(context, TXT_GENERAR_CSF, segundos=espera / 2)
    if boton is None:
        if diag:
            diag("servicio_reabierto")
        log.info("   Se intenta la ruta directa del servicio.")
        page.goto(cfg["urls"]["csf_directo"], wait_until="domcontentloaded", timeout=espera * 1000)
        _, boton = buscar_clicable(context, TXT_GENERAR_CSF, segundos=20)
    if boton is None:
        raise ErrorFlujo("No apareció el botón «Generar Constancia» después del acceso.")
    captura.limpiar()
    log.info("   Se presiona «Generar Constancia»; esperando el PDF…")
    boton.click(no_wait_after=True)
    pdf, txt = captura.esperar("CSF", rfc, espera)
    if not pdf:
        raise ErrorFlujo("Se presionó «Generar Constancia» pero no llegó el PDF.")
    return pdf, txt


def obtener_32d(context, cliente, credencial, cfg, log, diag=None):
    rfc = cliente["rfc"]
    espera = int(cfg["espera_maxima_seg"])
    captura = CapturaPDF(context, log)
    page = context.new_page()
    # Playwright reporta el error con la dirección inicial aunque haya fallado un redireccionamiento
    # (p. ej. el servidor de acceso loginda); se anota qué servidor no contestó realmente.
    fallidas = []
    context.on("requestfailed", lambda r: fallidas.append((_host(r.url), r.resource_type)))
    try:
        page.goto(cfg["urls"]["opinion_32d"], wait_until="domcontentloaded", timeout=espera * 1000)
    except Exception as e:
        primera = (str(e).splitlines() or [""])[0]
        if es_error_de_portal(primera) or "Timeout" in primera:
            error = re.search(r"net::\w+", primera)
            raise ErrorPortal(f"No contestó {_quien_fallo(fallidas, cfg)} "
                              f"({error.group(0) if error else primera[:80]}).")
        raise
    revisar_respuesta(page, "la entrada a la Opinión 32-D")
    _acceder(page, cliente, credencial, cfg, log)
    log.info("   Esperando el PDF de la Opinión…")
    pdf, txt = captura.esperar("32D", rfc, espera * 2 / 3)
    if pdf:
        return pdf, txt
    if diag:
        diag("despues_del_acceso")
    cerrar_avisos_emergentes(context)
    _, boton = buscar_clicable(context, TXT_BOTONES_32D, segundos=15, cerrar_avisos=False)
    if boton is not None:
        log.info("   Se presiona el botón de la opinión para obtener el PDF.")
        boton.click(no_wait_after=True)
        pdf, txt = captura.esperar("32D", rfc, espera)
        if pdf:
            return pdf, txt
    raise ErrorFlujo("No llegó el PDF de la Opinión del cumplimiento después del acceso.")


def _acceder(page, cliente, credencial, cfg, log):
    if cliente.get("metodo", "efirma") == "ciec":
        acceder_ciec(page, cliente["rfc"], credencial, int(cfg["espera_captcha_seg"]), log)
    else:
        acceder_efirma(page, Path(cliente["cer"]), Path(cliente["key"]), credencial, cliente["rfc"],
                       int(cfg["espera_maxima_seg"]), log)


def guardar_diagnostico(context, carpeta: Path, prefijo: str, log):
    """Capturas de pantalla y HTML de cada ventana para revisar qué pasó (solo en tu PC)."""
    try:
        carpeta.mkdir(parents=True, exist_ok=True)
        for i, page in enumerate(context.pages):
            if page.url in ("about:blank", ""):
                continue
            try:
                page.screenshot(path=str(carpeta / f"{prefijo}_v{i + 1}.png"), full_page=True, timeout=15000)
                (carpeta / f"{prefijo}_v{i + 1}.html").write_text(
                    f"<!-- {page.url} -->\n" + page.content(), encoding="utf-8")
            except Exception:
                continue
        log.info(f"   Diagnóstico guardado en {carpeta}")
    except Exception:
        pass
