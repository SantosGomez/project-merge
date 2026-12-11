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

import lectura_pdf

SEL_LOGIN = "#buttonFiel, #privateKeyPassword, #userCaptcha, #fileCertificate"
TXT_GENERAR_CSF = re.compile(r"generar\s+constancia", re.I)
TXT_BOTONES_32D = re.compile(r"descargar|generar|obtener|consultar|imprimir|ver\s+opini", re.I)
TXT_CERRAR_AVISOS = re.compile(r"^\s*(cerrar|continuar|omitir|m[aá]s tarde|×|x)\s*$", re.I)
JVBERI = re.compile(rb"JVBERi0[A-Za-z0-9+/=\\\r\n]{800,}")


class ErrorAcceso(Exception):
    pass


class ErrorFlujo(Exception):
    pass


# ----------------------------------------------------------------------------- captura de PDF
class CapturaPDF:
    """Junta cualquier PDF que aparezca: descarga, respuesta HTTP, ventana emergente,
    <embed>/<iframe> con data: o blob:, o PDF en base64 dentro de JSON/HTML."""

    def __init__(self, context, log):
        self.context = context
        self.log = log
        self.respuestas = []
        self.descargas = []
        self.vistos = set()
        context.on("response", self._resp)
        context.on("page", self._nueva_pagina)
        for p in context.pages:
            self._nueva_pagina(p)

    def _nueva_pagina(self, page):
        page.on("download", lambda d: self.descargas.append(d))

    def _resp(self, r):
        self.respuestas.append(r)

    def limpiar(self):
        self.respuestas.clear()
        self.descargas.clear()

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
        for r in pend:
            try:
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

    def _de_paginas(self):
        js = """() => Array.from(document.querySelectorAll('embed,iframe,object,a[href^="blob:"],a[href^="data:application/pdf"]'))
                 .map(e => e.src || e.data || e.href || '').filter(s => s && !s.startsWith('about:'))"""
        js_blob = """async (u) => { const r = await fetch(u); const a = new Uint8Array(await r.arrayBuffer());
                     let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
                     return btoa(s); }"""
        for page in list(self.context.pages):
            # Ventana abierta con el visor de PDF del navegador (modo visible): se vuelve a pedir el
            # mismo documento con la sesión activa.
            try:
                url = page.url
                if url.startswith("http") and url not in self.vistos and \
                        "pdf" in (page.evaluate("document.contentType") or "").lower():
                    self.vistos.add(url)
                    pdf = self._extraer(self.context.request.get(url, timeout=60000).body())
                    if pdf:
                        yield pdf, f"visor {url[:60]}"
            except Exception:
                pass
            for fr in page.frames:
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
                        elif src.startswith("http") and ("sat.gob.mx" in src or src.lower().endswith(".pdf")
                                                         or "127.0.0.1" in src or "localhost" in src):
                            pdf = self._extraer(self.context.request.get(src, timeout=60000).body())
                        else:
                            pdf = None
                        if pdf:
                            yield pdf, f"incrustado {src[:60]}"
                    except Exception:
                        continue

    def esperar(self, tipo: str, rfc: str, segundos: float):
        """Espera hasta `segundos` un PDF del tipo ('CSF' o '32D') que corresponda al RFC."""
        limite = time.time() + segundos
        otro_rfc = None
        while time.time() < limite:
            for gen in (self._de_descargas(), self._de_respuestas(), self._de_paginas()):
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


def acceder_efirma(page, cer: Path, key: Path, contrasena: str, rfc: str, espera: int, log):
    page.wait_for_selector("#buttonFiel, #privateKeyPassword", state="attached", timeout=espera * 1000)
    _esperar_carga(page, 500)
    if not page.locator("#privateKeyPassword").first.is_visible():
        destino = _param(page.url, "target")
        page.click("#buttonFiel")
        page.wait_for_selector("#privateKeyPassword", state="visible", timeout=espera * 1000)
        # En el acceso de la Constancia, al cambiar a e.firma el SAT pierde el destino (target) y,
        # tras entrar, ya no regresa al servicio. Se vuelve a abrir el formulario conservándolo.
        if destino and not _param(page.url, "target"):
            log.info("   Se conserva el destino del servicio al cambiar a e.firma.")
            page.goto(_con_param(page.url, "target", destino), wait_until="load", timeout=espera * 1000)
            page.wait_for_selector("#privateKeyPassword", state="visible", timeout=espera * 1000)
    _esperar_carga(page)

    # Cargar .cer y .key y confirmar que la página los tomó (nombre de archivo y RFC visibles)
    for intento in range(1, 4):
        if intento > 1:      # vaciar primero: si el archivo es el mismo, el navegador no avisa del cambio
            page.set_input_files("#fileCertificate", [])
            page.set_input_files("#filePrivateKey", [])
        page.set_input_files("#fileCertificate", str(cer))
        page.wait_for_timeout(700)
        page.set_input_files("#filePrivateKey", str(key))
        try:
            page.wait_for_function(JS_ARCHIVOS_LISTOS, timeout=10000)
            break
        except Exception:
            log.warning(f"   El portal aún no tomó los archivos de la e.firma (intento {intento}); se reintenta.")
            page.wait_for_timeout(2500)
    else:
        raise ErrorFlujo("El portal no cargó el .cer/.key de la e.firma (la página no respondió).")
    rfc_pantalla = page.input_value("#rfc").strip().upper()
    if rfc and rfc_pantalla != rfc.upper():
        log.warning(f"   El portal leyó el RFC {rfc_pantalla} del certificado (registrado: {rfc})")

    # La lectura de la llave es asíncrona: pausa, y contraseña tecleada como lo haría una persona
    page.wait_for_timeout(1500)
    campo = page.locator("#privateKeyPassword")
    campo.click()
    campo.fill("")
    campo.press_sequentially(contrasena, delay=70)
    page.wait_for_timeout(600)
    page.locator("#submit").click(timeout=15000)
    _esperar_salida_login(page, espera, log)
    try:
        page.wait_for_load_state("load", timeout=30000)
    except Exception:
        pass
    log.info(f"   Acceso correcto → {_sin_query(page.url)}")


def _sin_query(url: str) -> str:
    return url.split("?")[0].split("#")[0][:120]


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
    boton.click()
    pdf, txt = captura.esperar("CSF", rfc, espera)
    if not pdf:
        raise ErrorFlujo("Se presionó «Generar Constancia» pero no llegó el PDF.")
    return pdf, txt


def obtener_32d(context, cliente, credencial, cfg, log, diag=None):
    rfc = cliente["rfc"]
    espera = int(cfg["espera_maxima_seg"])
    captura = CapturaPDF(context, log)
    page = context.new_page()
    page.goto(cfg["urls"]["opinion_32d"], wait_until="domcontentloaded", timeout=espera * 1000)
    _acceder(page, cliente, credencial, cfg, log)
    pdf, txt = captura.esperar("32D", rfc, espera * 2 / 3)
    if pdf:
        return pdf, txt
    if diag:
        diag("despues_del_acceso")
    cerrar_avisos_emergentes(context)
    _, boton = buscar_clicable(context, TXT_BOTONES_32D, segundos=15, cerrar_avisos=False)
    if boton is not None:
        log.info("   Se presiona el botón de la opinión para obtener el PDF.")
        boton.click()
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
            try:
                page.screenshot(path=str(carpeta / f"{prefijo}_v{i + 1}.png"), full_page=True, timeout=15000)
                (carpeta / f"{prefijo}_v{i + 1}.html").write_text(
                    f"<!-- {page.url} -->\n" + page.content(), encoding="utf-8")
            except Exception:
                continue
        log.info(f"   Diagnóstico guardado en {carpeta}")
    except Exception:
        pass
