# -*- coding: utf-8 -*-
"""
Rebanadas 204a y 204b: entra al Buzón IMSS con la e.firma de UN cliente, descarga su opinión de cumplimiento de hoy y muestra el resultado.
La pide una persona, desde la terminal o con el botón del visor, con el navegador a la vista. La descarga diaria (imss_diario.py) usa las mismas funciones. Solo con --enviar guarda el PDF en Delgrow Flow.

OJO: entra a nombre del cliente y cada corrida genera una opinión nueva en su historial del IMSS. Úsalo solo con su permiso.

Orden:
  1. Toma la e.firma registrada en el Monitoreo SAT de esta PC, o los archivos que elijas (--archivos), y comprueba aquí que esté
     vigente y que la contraseña abra el .key.
  2. Pide confirmación y entra. La página del IMSS abre el .key en esta PC: al IMSS solo van el RFC y el .cer, que es público.
     Si la página cambiara y quisiera mandar la contraseña o el .key, la petición se bloquea y el programa se detiene. Se reconocen
     tal cual, en base64, hexadecimal, JSON o formulario; no si los cifrara antes, ni lo que el navegador no deja ver (`sendBeacon`).
  3. Con la sesión abierta recorre el portal como una persona: menú «Afiliación y Cobranza» → «32D Consultar Mi Opinión» → «Descargar».
     Toma la opinión y el listado de lo que el IMSS le contesta a esa pantalla.
  4. Cierra la sesión y guarda el PDF fuera del proyecto.

Nunca firma, acepta términos, autoriza a terceros ni abre notificaciones: el navegador rechaza lo que no esté en la lista de `permitida`.
Un solo intento, sin disfrazar el navegador: si hay captcha, bloqueo o rechazo, se detiene.
Nunca imprime la contraseña, las rutas de la e.firma ni el texto de una excepción.

Uso (con el Python del motor):
  python leer_imss.py --sin-entrar     abre la página de acceso y termina, sin e.firma
  python leer_imss.py --lista
  python leer_imss.py RFC
  python leer_imss.py --archivos
  python leer_imss.py RFC --enviar     además la guarda en el visor (con DELGROWFLOW_URL y SAT_API_KEY en el entorno)
"""

import argparse
import base64
import binascii
import json
import msvcrt
import os
import re
import sys
import time
import unicodedata
from contextlib import contextmanager
from datetime import date, datetime
from urllib.parse import unquote_to_bytes, urlsplit

import leer_repse
import recoger_buzon
from leer_repse import Detenido

BUZON = "https://buzon.imss.gob.mx"
FIRMA = "https://firmadigitalssl.imss.gob.mx"
ACCESO, SALIDA, PORTAL = "/buzonimss/login", "/buzonimss/logout", "/buzonimss/portal-app/"
SERVICIO = "/buzonimss/msbuzonimss-"
ENTRAR = SERVICIO + "seguridad/v1/login"
CONTEXTO = SERVICIO + "portal/v1/contexto"
DESCARGAR = SERVICIO + "terceros/v1/mi-opinion/descargar"
LISTADO = SERVICIO + "terceros/v1/mi-opinion/listado"
RENOVAR = SERVICIO + "seguridad/v1/refresh"
SIGUE_ABIERTA = SERVICIO + "misdocumentos/v1/keepAlive"  # el portal avisa que hay actividad; si se le niega, cierra la sesión
WIDGET = "/firmaElectronicaWeb/widget/chfecyn"
VALIDAR = "/firmaElectronicaWeb/chfecynWebService/FirmaElectronicaDTService"
PROTECCION = "/_Incapsula_Resource"  # el IMSS comprueba con esto el navegador; no se toca
PAGINAS_DE_ACCESO = {ACCESO, PROTECCION, SERVICIO + "seguridad/v1/configuracion-firma"}
ARCHIVOS_DEL_BUZON = tuple(f"/buzonimss/{c}/" for c in ("angular-dist", "css", "js", "images", "vendor"))
ARCHIVOS_DE_FIRMA = "/firmaElectronicaWeb/chfecynWeb/"
ESPERA_MS = 60_000
VECES_EN_EL_PORTAL = 3  # con la sesión abierta el IMSS tarda más: hasta 3 minutos por paso
BLOQUEO = "incapsula incident"
SENTIDOS = {"positiva": "positiva", "positivo": "positiva", "negativa": "negativa", "negativo": "negativa",
            "sin opinion": "sin_opinion"}
HECHA_AQUI = "x-lector-imss"  # marca los «no permitido» que contesta este programa, para no tomarlos por respuestas del IMSS
# Las peticiones de un SharedWorker no pasan por `filtrar`; el portal no los usa.
SIN_TRABAJADORES = "delete window.SharedWorker; window.open = () => null"
# Cómo quedó el portal, para saber por qué se detuvo. De la clave de acceso solo dice si está y cuánto le queda, nunca su valor.
ESTADO_DEL_PORTAL = """() => { const vence = (t) => { try { return `vence en ${Math.round(JSON.parse(atob(t.split('.')[1].replace(/-/g, '+')
    .replace(/_/g, '/'))).exp - Date.now() / 1000)} s` } catch { return 'no se pudo leer' } }
  const guardada = sessionStorage.getItem('4uthT0k3n') || sessionStorage.getItem('token'), pagina = window.AppBootstrap
  const aviso = document.querySelector('app-modal')
  return [`pantalla: ${location.pathname}${location.hash.split('?')[0]}`, `clave guardada: ${guardada ? vence(guardada) : 'no hay'}`,
    `clave en la portada: ${!pagina ? 'la portada no la trae' : pagina.token ? vence(pagina.token) : 'vacía'}`,
    `programa del portal: ${document.querySelector('app-root') ? 'sí' : 'no'}`, `aviso: ${(aviso?.innerText || 'ninguno').trim().slice(0, 200)}`] }"""
MENU, OPCION = "Afiliación y Cobranza", "32D Consultar Mi Opinión"


# --------------------------------------------------------------------------------------------------- datos

def leer_sentido(texto):
    """«positiva», «negativa», «sin_opinion», o None si el IMSS puso otra cosa: no se adivina."""
    plano = "".join(c for c in unicodedata.normalize("NFD", str(texto or "")) if not unicodedata.combining(c))
    return SENTIDOS.get(" ".join(plano.lower().split()).removeprefix("opinion "))  # el IMSS escribe «Opinión Positiva»


def sentido_del_pdf(pdf):
    """El que está escrito en el documento («Opinion:POSITIVA»), o None si no se encuentra o es desconocido."""
    recoger_buzon.modulos_del_motor()
    import lectura_pdf

    try:
        escritos = re.findall(r"opini[oó]n\s*:\s*([a-z]+)", lectura_pdf.texto_pdf(pdf), re.IGNORECASE)
    except Exception:
        return None
    sentidos = {leer_sentido(e) for e in escritos} - {None}  # también hay frases como «respuesta de opinión: En atención a…»
    return sentidos.pop() if len(sentidos) == 1 else None


def leer_fecha(valor):
    """Fecha y hora local, venga en texto ISO o en milisegundos. None si no es una fecha."""
    try:
        if isinstance(valor, int) and not isinstance(valor, bool):
            return datetime.fromtimestamp(valor / 1000)
        fecha = datetime.fromisoformat(valor)
        return fecha.astimezone().replace(tzinfo=None) if fecha.tzinfo else fecha
    except (TypeError, ValueError, OverflowError, OSError):
        return None


def renglon_de_hoy(listado, antes=None):
    """La consulta más reciente, si es de hoy y no estaba ya en el listado de `antes`: esa sería de otra opinión."""
    renglones = listado.get("content") if isinstance(listado, dict) else None
    con_fecha = [(leer_fecha(r.get("fecConsulta")), r) for r in renglones or [] if isinstance(r, dict)]
    fecha, renglon = max((x for x in con_fecha if x[0]), key=lambda x: x[0], default=(None, None))
    vistos = (antes.get("content") if isinstance(antes, dict) else None) or []
    return renglon if fecha and fecha.date() == date.today() and renglon not in vistos else {}


def abrir_documento(respuesta, rfc):
    """El PDF de la respuesta, solo si es de ese RFC."""
    if not isinstance(respuesta, dict) or respuesta.get("codigo") != 0 or not respuesta.get("documento"):
        mensaje = respuesta.get("mensaje") if isinstance(respuesta, dict) else None
        raise Detenido(f"El IMSS no entregó la opinión. {str(mensaje or 'No dijo por qué.')[:200]}")
    try:
        pdf = base64.b64decode(respuesta["documento"], validate=True)
    except (binascii.Error, TypeError, ValueError):
        pdf = b""
    if not pdf.startswith(b"%PDF"):
        raise Detenido("Lo que entregó el IMSS no es un PDF.")
    recoger_buzon.modulos_del_motor()
    import lectura_pdf

    try:
        texto = re.sub(r"\s+", "", lectura_pdf.texto_pdf(pdf)).upper()
    except Exception:
        texto = ""
    if respuesta.get("desRfc") not in (None, "", rfc) or rfc not in texto:
        raise Detenido("No se pudo comprobar que el PDF sea de ese RFC. No se guardó.")
    return pdf


def formas_secretas(datos):
    """Las maneras en que la contraseña o el .key podrían ir dentro de una petición."""
    clave, llave = datos["contrasena"], datos["key"]
    textos = (clave, json.dumps(clave)[1:-1], json.dumps(clave, ensure_ascii=False)[1:-1], llave.hex(), llave.hex().upper())
    en_base64 = (base64.b64encode(s).rstrip(b"=") for s in (clave.encode("utf-8"), llave))
    return [s for s in (llave, *(t.encode("utf-8") for t in textos), *en_base64) if s]


def lleva_secreto(solicitud, secretos):
    """Busca en la dirección, las cabeceras y el cuerpo, tal cual y como los leería un formulario."""
    partes = [solicitud.url.encode("utf-8"), *(v.encode("utf-8") for v in solicitud.headers.values()), solicitud.post_data_buffer or b""]
    vistas = [v for p in partes for v in (p, unquote_to_bytes(p), unquote_to_bytes(p.replace(b"+", b" ")))]
    return any(s in v for s in secretos for v in vistas)


# ------------------------------------------------------------------------------------------------- lectura

def leer_opinion(datos, base=BUZON, firma=FIRMA, visible=True, canal="msedge", espera_ms=ESPERA_MS):
    """Entra, descarga, lee y sale. Con `datos` en None solo abre la página de acceso. `base` y `firma` solo cambian en las pruebas."""
    os.environ.pop("DEBUG", None)  # con DEBUG=pw:api Playwright escribe en pantalla lo que se teclea
    from playwright.sync_api import Error as ErrorNavegador, Response, sync_playwright

    bloqueadas = []
    fase = {"es": "acceso", "fuga": False, "expulsado": False, "paso": "abrir la página de acceso"}  # acceso → sesion → salida
    propias = []
    una_vez = set()  # los únicos envíos posibles; cada uno se habilita justo antes y se gasta al usarlo
    secretos = formas_secretas(datos) if datos else []

    def de_otra_ventana(solicitud):
        """El lector solo usa sus propias pestañas; una que abra el portal no puede pedir nada."""
        try:
            return solicitud.frame.page not in propias
        except ErrorNavegador:  # así responde una ventana que apenas se está abriendo
            return True

    def permitida(solicitud, url):
        origen, ruta, metodo = f"{url.scheme}://{url.netloc}", url.path, solicitud.method
        if "%" in ruta or origen not in (base, firma) or de_otra_ventana(solicitud):
            return False
        envio = f"{origen}{ruta}"
        if metodo == "POST" and envio in una_vez:
            una_vez.discard(envio)
            if ruta == ENTRAR:
                fase["es"] = "sesion"
            return True
        if fase["es"] == "acceso":
            if ruta == PROTECCION or (origen == firma and metodo == "POST" and ruta == WIDGET):
                return True
            return metodo == "GET" and (ruta.startswith(ARCHIVOS_DE_FIRMA) if origen == firma else
                                        ruta in PAGINAS_DE_ACCESO or ruta.startswith(ARCHIVOS_DEL_BUZON))
        if fase["es"] == "sesion":
            if origen != base:
                return False
            return ruta == PROTECCION or (metodo == "POST" and ruta == RENOVAR) or (
                metodo == "GET" and (ruta in (PORTAL, CONTEXTO, LISTADO, SIGUE_ABIERTA) or ruta.startswith(ARCHIVOS_DEL_BUZON)))
        return origen == base and metodo == "GET" and ruta in (SALIDA, ACCESO)

    def filtrar(route):
        solicitud, url = route.request, urlsplit(route.request.url)
        if lleva_secreto(solicitud, secretos):
            fase["fuga"] = True  # sin anotar la dirección: podría llevar la contraseña
            return route.abort()
        if permitida(solicitud, url):
            return route.continue_()
        bloqueadas.append(f"{solicitud.method} {url.hostname}{url.path}")
        if fase["es"] == "sesion":
            if solicitud.is_navigation_request() and url.path in (SALIDA, ACCESO) and not de_otra_ventana(solicitud):
                fase["expulsado"] = True
            elif f"{url.scheme}://{url.netloc}" == base:
                # Si la petición se corta, el portal cree que se cayó la sesión y la cierra. Con un «no permitido» sigue.
                return route.fulfill(status=403, headers={"Content-Type": "application/json", HECHA_AQUI: "1"}, body="{}")
        return route.abort()

    def cortar_redirecciones(pagina):
        """Con la sesión abierta, una petición redirigida llegaría a otra ruta sin pasar por `filtrar`. Se corta antes de seguirla."""
        cdp = contexto.new_cdp_session(pagina)

        def respondida(e):
            redirige = 300 <= e.get("responseStatusCode", 0) < 400
            try:
                if redirige:
                    # Un archivo suelto o un marco no dicen nada de la sesión; la página o una consulta, sí.
                    if e.get("resourceType") in ("Document", "XHR", "Fetch"):
                        fase["expulsado"] = True
                    cdp.send("Fetch.failRequest", {"requestId": e["requestId"], "errorReason": "Aborted"})
                else:
                    cdp.send("Fetch.continueRequest", {"requestId": e["requestId"]})
            except ErrorNavegador:
                pass  # la página ya cambió: esa petición no existe

        cdp.on("Fetch.requestPaused", respondida)
        cdp.send("Fetch.enable", {"patterns": [{"urlPattern": f"{base}/*", "requestStage": "Response"}]})

    def revisar_fuga():
        if fase["fuga"]:
            raise Detenido("La página quiso enviar la contraseña o el .key: se bloqueó. Avisa a sistemas antes de volver a usarlo.", "fuga")

    def revisar_bloqueo(pagina):
        if pagina.locator(leer_repse.HAY_CAPTCHA).count():
            raise Detenido("El portal pide un captcha. No se usó la e.firma.", "captcha")
        if BLOQUEO in pagina.content().lower():
            raise Detenido("El portal bloqueó la entrada automática. No se usó la e.firma.", "captcha")

    def esperar(pagina, ruta, despues_de=None):
        """La primera respuesta del IMSS en esa ruta. Con `despues_de`, solo si el portal la pidió después de esa otra respuesta:
        una pedida antes puede llegar tarde y traer datos viejos."""
        limite = time.monotonic() + espera_ms * VECES_EN_EL_PORTAL / 1000
        while True:
            revisar_fuga()
            recientes = eventos[eventos.index(despues_de) + 1:] if despues_de else eventos
            for r in recientes:
                if isinstance(r, Response) and urlsplit(r.url).path == ruta and (not despues_de or r.request in recientes):
                    return r
            # El portal comprueba la clave en la PC: si no le sirve, vuelve a su pantalla de entrada sin preguntarle nada al IMSS.
            if fase["expulsado"] or urlsplit(pagina.url).fragment.startswith("/login"):
                raise Detenido(f"El IMSS no reconoció la sesión al {fase['paso']}.")
            if time.monotonic() > limite:
                raise Detenido(f"El portal no respondió a tiempo al {fase['paso']}.")
            pagina.wait_for_timeout(100)

    def describir(pagina):
        """Lo que vio el lector con la sesión abierta. Solo rutas, respuestas y estado: ni claves ni datos del cliente."""
        print("\nPara sistemas, cómo quedó el portal:")
        vistas = [f"{r.status} {r.request.method} {urlsplit(r.url).path}" for r in eventos if isinstance(r, Response)]
        desde = next((n for n, v in enumerate(vistas) if v.endswith(ENTRAR)), 0)
        for v in vistas[desde:]:
            if not (v.startswith("200") and any(c in v for c in ARCHIVOS_DEL_BUZON)):
                print(f"  {v}")
        try:
            # Con límite: mientras el portal no contesta, preguntarle a la página se queda esperando sin fin.
            for renglon in pagina.wait_for_function(ESTADO_DEL_PORTAL, timeout=5000).json_value():
                print(f"  {renglon}")
        except ErrorNavegador:
            print("  la página no contestaba")
        print(f"  fallas de sus programas: {', '.join(sorted(set(errores))) or 'ninguna'}")
        propias_del_imss = sorted({b for b in bloqueadas if urlsplit(base).hostname in b})
        print(f"  no permitido por el lector: {', '.join(propias_del_imss) or 'nada'}")

    def leer_texto(r):
        texto = r.text()
        if BLOQUEO in texto.lower():
            raise Detenido("Entró, pero el portal bloqueó la consulta automática.", "captcha")
        return texto

    def leer_json(r):
        texto = leer_texto(r)
        try:
            datos_json = json.loads(texto)
        except ValueError:
            datos_json = None
        if r.status >= 400 or datos_json is None:
            mensaje = datos_json.get("mensaje") if isinstance(datos_json, dict) else None
            raise Detenido(f"El IMSS respondió {r.status} al {fase['paso']}. {str(mensaje or '')[:200]}")
        return datos_json

    with sync_playwright() as p:
        # Ni una redirección puede salir del IMSS: el navegador no encuentra ningún otro servidor.
        excepciones = ", ".join(f"EXCLUDE {urlsplit(s).hostname}" for s in (base, firma))
        navegador = p.chromium.launch(channel=canal, headless=not visible, args=[f"--host-resolver-rules=MAP * ~NOTFOUND, {excepciones}"])
        pagina = None
        try:
            contexto = navegador.new_context(service_workers="block", accept_downloads=False, locale="es-MX")
            contexto.set_default_timeout(espera_ms)
            contexto.route("**/*", filtrar)
            contexto.route_web_socket("**/*", lambda ws: ws.close())
            contexto.add_init_script(SIN_TRABAJADORES)
            pagina = contexto.new_page()
            propias.append(pagina)
            entradas, eventos, errores = [], [], []  # `eventos`: peticiones y respuestas del Buzón, en orden
            pagina.on("response", lambda r: entradas.append(r) if r.request.method == "POST" and
                      urlsplit(r.url).path == ENTRAR else None)
            pagina.on("response", lambda r: eventos.append(r) if r.url.startswith(base) and HECHA_AQUI not in r.headers else None)
            pagina.on("request", lambda r: eventos.append(r) if r.url.startswith(base) else None)

            pagina.on("pageerror", lambda e: errores.append(e.name or "Error"))

            respuesta = pagina.goto(base + ACCESO, wait_until="domcontentloaded")
            revisar_bloqueo(pagina)
            if respuesta is None or respuesta.status >= 400:
                raise Detenido(f"El portal respondió {respuesta.status if respuesta else 'sin datos'}. No se usó la e.firma.")
            try:
                pagina.frame_locator("#formFirmaDigital").locator("#botonValidarCert").wait_for()
            except ErrorNavegador:
                revisar_bloqueo(pagina)
                raise Detenido("No apareció el recuadro de la e.firma: el portal cambió o está fallando. No se usó la e.firma.") from None
            recuadro = pagina.locator("#formFirmaDigital").element_handle().content_frame()
            if not recuadro.url.startswith(firma + WIDGET):
                raise Detenido("El recuadro de la e.firma no es el del IMSS. No se usó la e.firma.")
            revisar_bloqueo(pagina)
            if datos is None:
                return None

            fase["paso"] = "llenar la e.firma (no se envió nada)"
            rfc = datos["rfc"]
            # Las ventanas ocultas del recuadro se esconden con una hoja de estilos de gob.mx, que aquí está bloqueada: sin esto tapan el botón.
            recuadro.add_style_tag(content=".modal { display: none !important }")
            recuadro.set_input_files("#inputCertificado", {"name": f"{rfc}.cer", "mimeType": "application/x-x509-ca-cert", "buffer": datos["cer"]})
            recuadro.set_input_files("#inputKey", {"name": f"{rfc}.key", "mimeType": "application/octet-stream", "buffer": datos["key"]})
            recuadro.fill("#inputRFC", rfc)
            recuadro.fill("#inputPassword", datos["contrasena"])
            cortar_redirecciones(pagina)
            una_vez.update((firma + VALIDAR, base + ENTRAR))
            recuadro.click("#botonValidarCert")

            fase["paso"] = "validar la e.firma"
            limite = time.monotonic() + espera_ms / 1000
            while not entradas:
                pagina.wait_for_timeout(100)
                revisar_fuga()
                aviso = "" if fase["es"] == "sesion" else recuadro.evaluate(
                    "() => { const a = document.querySelector('#alertaUsuario'); return a && a.offsetParent ? a.innerText.trim() : '' }")
                if aviso and "exitosa" not in aviso:
                    ajeno = "petici" in aviso or "no disponible" in aviso  # falla del servicio, no de la e.firma
                    raise Detenido(f"El IMSS no validó la e.firma: {aviso[:200]}", "portal" if ajeno else "rechazada")
                if time.monotonic() > limite:
                    raise Detenido("El IMSS no terminó de validar la e.firma a tiempo.")
            revisar_fuga()
            entrada = entradas[0].status
            if entrada >= 400:
                if entrada == 403:  # el IMSS contesta igual cuando bloquea al navegador: no es culpa de la e.firma
                    try:
                        bloqueo = BLOQUEO in entradas[0].text().lower()
                    except ErrorNavegador:
                        bloqueo = True  # sin poder leer el motivo, no se culpa a la e.firma
                    if bloqueo:
                        raise Detenido("El portal bloqueó la entrada automática.", "captcha")
                raise Detenido(f"El Buzón no aceptó la entrada (respuesta {entrada}). No lo intentes muchas veces.",
                               "portal" if entrada in leer_repse.NO_ES_RECHAZO or entrada >= 500 else "rechazada")

            fase["paso"] = "abrir el portal"
            print("La e.firma fue aceptada. El portal del IMSS puede tardar hasta 3 minutos en abrir; no cierres Edge.")
            pagina.set_default_timeout(espera_ms * VECES_EN_EL_PORTAL)
            portada = esperar(pagina, PORTAL)
            if portada.status >= 300:
                raise Detenido(f"El IMSS no abrió el portal después de entrar (respuesta {portada.status}).")
            try:
                leer_texto(portada)
            except ErrorNavegador:
                pass  # el portal ya cambió de página; la siguiente espera dirá qué pasó
            fase["paso"] = "cargar los datos del cliente en el portal"
            estado = leer_json(esperar(pagina, CONTEXTO))
            # Las mismas condiciones con que el portal muestra «32D Consultar Mi Opinión» en su menú.
            faltan = [c for c in ("indAceptarBuzon", "indConfirmoMediosContacto", "indAbrirProduccion")
                      if not (isinstance(estado, dict) and estado.get(c))]
            if faltan:
                raise Detenido("Ese Buzón no tiene disponible «32D Consultar Mi Opinión». Lo normal es que falte activarlo o confirmar los "
                               f"medios de contacto; lo hace el cliente. (Falta: {', '.join(faltan)})", "sin_activar")
            fase["paso"] = f"abrir «{OPCION}» en el menú"
            pagina.locator(f'a[title="{MENU}"]').click()
            pagina.locator(".dropdown-menu a").get_by_text(OPCION, exact=True).click()
            antes = leer_json(esperar(pagina, LISTADO))
            fase["paso"] = "descargar la opinión"
            una_vez.add(base + DESCARGAR)
            pagina.locator('app-consulta-mi-opinion a[title="Descargar"]').click()
            descarga = esperar(pagina, DESCARGAR)
            pdf = abrir_documento(leer_json(descarga), rfc)
            fase["paso"] = "leer el listado"  # la pantalla lo vuelve a pedir sola después de descargar
            try:
                renglon = renglon_de_hoy(leer_json(esperar(pagina, LISTADO, despues_de=descarga)), antes)
            except (Detenido, ErrorNavegador):
                revisar_fuga()
                renglon = {}  # la opinión ya se generó: se entrega el PDF y se avisa que falta el sentido
            return {"pdf": pdf, "texto_sentido": renglon.get("desSentidoOpinion"), "sentido": leer_sentido(renglon.get("desSentidoOpinion")),
                    "vigencia": leer_fecha(renglon.get("fecVigencia")), "trabajadores": renglon.get("numTrabajadores"),
                    "bloqueadas": bloqueadas}
        except Detenido as e:
            if fase["es"] == "sesion" and not fase["fuga"] and e.codigo == "portal":
                describir(pagina)
            raise
        except ErrorNavegador as e:
            revisar_fuga()
            if fase["es"] == "sesion":
                describir(pagina)
            raise Detenido(f"El portal no respondió como se esperaba al {fase['paso']} ({type(e).__name__}).") from None
        finally:
            if fase["es"] == "sesion":
                fase["es"] = "salida"
                una_vez.clear()
                cerrada = False
                for _ in range(2):
                    try:
                        # En otra pestaña: al salir de la suya, el portal podría enviar algo que el navegador no deja filtrar.
                        propias.append(contexto.new_page())
                        r = propias[-1].goto(base + SALIDA, wait_until="domcontentloaded")
                        cerrada = r is not None and r.ok
                    except ErrorNavegador:
                        pass
                    if cerrada:
                        break
                if not cerrada:
                    print("No se pudo confirmar el cierre de sesión en el portal: la sesión vence sola más tarde.")
            try:
                navegador.close()
            except ErrorNavegador:
                pass  # ya estaba cerrado: no debe tapar lo que pasó en el portal


# -------------------------------------------------------------------------------------- Delgrow Flow (--enviar)

class App:
    """Guarda la opinión en Delgrow Flow. Solo salen el RFC, la fecha, el sentido, la vigencia y el PDF."""

    def __init__(self):
        self.base, self.clave = (os.environ.get("DELGROWFLOW_URL") or "").rstrip("/"), os.environ.get("SAT_API_KEY") or ""
        if not self.base or not self.clave:
            raise Detenido("Para --enviar faltan DELGROWFLOW_URL y SAT_API_KEY. No se entró al portal.")
        # Un envío vacío: si la clave y la versión del servidor sirven, contesta 400. Así no se genera una opinión que no se pueda guardar.
        codigo, _ = self.llamar({})
        if codigo != 400:
            raise Detenido(f"Delgrow Flow respondió {codigo}: revisa la clave y que el servidor esté actualizado. No se entró al portal.")

    def llamar(self, cuerpo):
        try:
            return recoger_buzon.llamar(self.base, self.clave, "PUT", "/sat/buzon/imss", cuerpo)
        except recoger_buzon.ErrorDeRed as e:
            raise Detenido(f"{e}.") from None

    def enviar(self, rfc, fecha, leido):
        vigencia, en_pdf = leido["vigencia"], sentido_del_pdf(leido["pdf"])
        sentido = en_pdf or leido["sentido"]
        if en_pdf and leido["sentido"] and en_pdf != leido["sentido"]:
            print("OJO: la opinión del PDF no coincide con la del listado. Se guarda sin decir si es positiva o negativa; revisa el PDF.")
            sentido = None
        try:
            codigo, guardada = self.llamar({
                "rfc": rfc, "fecha": f"{fecha:%Y-%m-%d %H:%M:%S}", "sentido": sentido or "",
                "vigencia": f"{vigencia:%Y-%m-%d %H:%M:%S}" if vigencia else None, "pdf": base64.b64encode(leido["pdf"]).decode("ascii")})
            motivo = f"respondió {codigo}."
        except Detenido as e:
            codigo, motivo = None, f"no contestó: {e}"
        if codigo != 200:
            print(f"OJO: no se guardó en Delgrow Flow, que {motivo} El PDF sigue en esta PC.")
            return False
        print("Guardado en Delgrow Flow." if guardada.get("clienteId") else
              "Guardado en Delgrow Flow, pero ese RFC no está en Clientes: solo lo ve quien ve a todos los clientes.")
        return True


# ------------------------------------------------------------------------------------------------ pantalla

@contextmanager
def candado(espera_seg=0):
    """Una entrada al IMSS a la vez en esta PC: a mano, con el botón del visor o la diaria. Windows lo suelta solo si el programa se cierra."""
    comun, _ = recoger_buzon.modulos_del_motor()
    limite = time.monotonic() + espera_seg
    with open(comun.datos_locales() / "imss.lock", "a") as f:
        while True:
            f.seek(0)
            try:
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
                break
            except OSError:
                if time.monotonic() >= limite:
                    raise Detenido("Ya hay otra consulta al IMSS en marcha en esta PC. Inténtalo cuando termine.") from None
                time.sleep(5)
        try:
            yield
        finally:
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)


def guardar(pdf, rfc, carpeta="imss_pruebas"):
    """Fuera del proyecto (Apache sirve esa carpeta) y sin mezclarse con lo del Monitoreo SAT."""
    comun, _ = recoger_buzon.modulos_del_motor()
    carpeta = comun.datos_locales() / carpeta
    carpeta.mkdir(exist_ok=True)
    destino = carpeta / f"{rfc}_IMSS_{datetime.now():%Y%m%d_%H%M%S}.pdf"
    destino.write_bytes(pdf)
    return destino


def recordar(datos, codigo):
    """Para que la descarga diaria no insista con una e.firma que aquí se rechazó, ni entre si la página quiso sacar la contraseña."""
    import imss_diario  # aquí, porque ese módulo usa este
    try:
        estado = imss_diario.Estado()
        if codigo in ("ok", "rechazada"):
            estado.rechazo(datos, codigo == "rechazada")
        elif codigo == "fuga":
            estado.cambiar(fuga=True)
    except (Detenido, OSError):
        print("No se pudo anotar el resultado para la descarga diaria.")


def mostrar(leido, destino, segundos):
    vigencia, trabajadores = leido["vigencia"], leido["trabajadores"]
    print("\nRESULTADO")
    print(f"  Opinión:        {leido['texto_sentido'] or 'no apareció en el listado de hoy: revísala en el PDF'}")
    if leido["texto_sentido"] and not leido["sentido"]:
        print("                  OJO: es un resultado que el programa no conoce. Anótalo para agregarlo.")
    print(f"  Vigente hasta:  {vigencia.strftime('%d-%m-%Y %H:%M') if vigencia else 'no disponible'}")
    print(f"  Trabajadores:   {'no disponible' if trabajadores is None else f'{trabajadores} según el listado; puede no coincidir con el PDF'}")
    print(f"  Tiempo:         {segundos:.0f} s")
    print(f"  PDF guardado:   {destino}")
    consultas = sorted({b for b in leido["bloqueadas"] if "/msbuzonimss-" in b})  # sin estilos, fuentes ni programas de adorno
    if consultas:
        print("  Bloqueado por seguridad: " + ", ".join(consultas))


def main(argv=None):
    p = argparse.ArgumentParser(description="Prueba: descarga la opinión de cumplimiento del IMSS de un cliente.")
    p.add_argument("rfc", nargs="?")
    p.add_argument("--lista", action="store_true", help="clientes con e.firma en esta PC")
    p.add_argument("--archivos", action="store_true", help="elegir el .cer y el .key y escribir la contraseña")
    p.add_argument("--enviar", action="store_true", help="guardar la opinión en Delgrow Flow")
    p.add_argument("--confirmado", action="store_true", help="no preguntar por el permiso: ya se confirmó en Delgrow Flow")
    p.add_argument("--sin-entrar", action="store_true", help="solo comprobar que la página de acceso abre, sin e.firma")
    args = p.parse_args(argv)
    if args.lista:
        return leer_repse.main(["--lista"])
    if bool(args.rfc) + args.archivos + args.sin_entrar != 1:
        p.error("escribe el RFC del cliente, o usa --archivos, --lista o --sin-entrar")
    if args.confirmado and not (args.rfc and args.enviar):
        p.error("--confirmado solo va con un RFC y --enviar")
    try:
        if args.sin_entrar:
            leer_opinion(None)
            print("La página de acceso abre y muestra el recuadro de la e.firma. No se entró.")
            return 0
        datos = leer_repse.pedir_efirma() if args.archivos else leer_repse.cargar_efirma(args.rfc.strip().upper())
        rfc = datos["rfc"]
        app = App() if args.enviar else None
        print("1/2 La e.firma está vigente y la contraseña abre el .key.")
        print(f"2/2 Se entrará al Buzón IMSS a nombre de\n    {datos['nombre']} ({rfc}) y se generará su opinión de hoy.")
        if not args.confirmado and input("    ¿Tienes permiso del cliente? Escribe su RFC para continuar: ").strip().upper() != rfc:
            print("Cancelado. No se entró al portal.")
            return 1
        with candado():
            inicio = time.monotonic()
            try:
                leido = leer_opinion(datos)
            except Detenido as e:
                recordar(datos, e.codigo)
                raise
            fecha = datetime.now()
            recordar(datos, "ok")
            mostrar(leido, guardar(leido["pdf"], rfc), time.monotonic() - inicio)
        if app:
            return 0 if app.enviar(rfc, fecha, leido) else 1
        return 0 if leido["sentido"] else 1
    except Detenido as e:
        print(f"\nDETENIDO: {e}")
    except (KeyboardInterrupt, EOFError):
        print("\nCancelado.")
    except Exception as e:  # solo el tipo: el texto podría citar lo escrito en el formulario
        print(f"\nDETENIDO: falla inesperada ({type(e).__name__}).")
    return 1


if __name__ == "__main__":
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    sys.exit(main())
