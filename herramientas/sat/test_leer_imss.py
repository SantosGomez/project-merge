# -*- coding: utf-8 -*-
"""
Pruebas de leer_imss.py (rebanada 204a) contra un Buzón IMSS simulado en esta PC y una e.firma de prueba. Nunca se entra al
portal real ni se lee una e.firma registrada.

  motor\\.venv\\Scripts\\python.exe -B -m unittest test_leer_imss -v
"""

import base64
import io
import json
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

import leer_imss
import leer_repse
import test_recoger_buzon

RFC = "ZZTX010101AA1"
OTRO = "ZZTY010101AA2"
CONTRASENA = "zz_test_CENTINELA_ñ_204"
ACTIVADO = {"autenticado": True, "indAceptarBuzon": True, "indConfirmoMediosContacto": True, "indAbrirProduccion": True}

ACCESO = """<body><h2>Buzón IMSS</h2>EXTRA<iframe id="formFirmaDigital" name="formFirmaDigital"></iframe>
<form id="w" method="post" target="formFirmaDigital"><input type="hidden" name="params" value="{}"></form><script>
const seg = '/buzonimss/msbuzonimss-seguridad/v1/', post = { method: 'POST', body: '{}' }
fetch(seg + 'configuracion-firma').then((r) => r.json()).then((c) => {
  w.action = c.urlFirmaDigital + '/firmaElectronicaWeb/widget/chfecyn'; w.submit()
  addEventListener('message', async (e) => {
    if (e.origin !== c.urlFirmaOrigen) return
    const d = JSON.parse(e.data)
    if (d.resultado !== 0) return
    const entrar = () => fetch(seg + 'login', { method: 'POST', body: JSON.stringify(d) })
    const r = await entrar(); entrar().catch(() => {})
    for (const malo of ['msbuzonimss-terceros/v1/opinion-publica/autorizar', 'msbuzonimss-terceros/v1/mi-opinion/descargar',
      'msbuzonimss-activacion/v1/aceptar-terminos']) fetch('/buzonimss/' + malo, post).catch(() => {})
    fetch('/buzonimss/msbuzonimss-misnotificaciones/v1/listado').catch(() => {})
    if (!r.ok) return
    const { token } = await r.json(); if (token) sessionStorage.setItem('token', token)
    setTimeout(() => { location.href = '/buzonimss/portal-app/#/imss' }, 50) }) })
</script></body>"""

WIDGET = """<body><div id="alertaUsuario" style="display:none"><span id="textoAlertaUsuario"></span></div>
<input id="inputRFC"><input type="file" id="inputCertificado"><input type="file" id="inputKey">
<input type="password" id="inputPassword"><input type="button" id="botonValidarCert" value="Validar">
<div class="modal fade" id="modalFirma" style="position:fixed;inset:0">Sin la hoja de estilos de gob.mx, tapa el botón</div><script>
botonValidarCert.onclick = async () => { const FALLA = %s
  const b64 = async (i) => btoa(String.fromCharCode(...new Uint8Array(await i.files[0].arrayBuffer())))
  const avisa = (t) => { textoAlertaUsuario.textContent = t; alertaUsuario.style.display = 'block' }
  if (FALLA === 'rechaza') return avisa("El 'Certificado' esta revocado o no se encuentra activo.")
  const clave = inputPassword.value, llave = await b64(inputKey), servicio = '/firmaElectronicaWeb/chfecynWebService/FirmaElectronicaDTService'
  const fugas = { directa: () => [servicio, 'POST', clave], llave: () => [servicio, 'POST', llave],
    formulario: () => [servicio, 'POST', new URLSearchParams({ clave })], llave_en_formulario: () => [servicio, 'POST', new URLSearchParams({ llave })],
    base64: () => [servicio, 'POST', btoa(unescape(encodeURIComponent(clave)))], json: () => [servicio, 'POST', JSON.stringify({ clave }).replace('ñ', '\\\\u00f1')],
    direccion: () => ['/firmaElectronicaWeb/chfecynWeb/x.png?p=' + encodeURIComponent(clave), 'GET'],
    otro_metodo: () => ['/_Incapsula_Resource', 'PUT', clave],
    cabecera: () => ['/firmaElectronicaWeb/chfecynWeb/x.png', 'GET', undefined, { 'X-Dato': encodeURIComponent(clave) }] }
  if (fugas[FALLA]) { const [u, method, body, headers] = fugas[FALLA](); await fetch(u, { method, body, headers }).catch(() => {}) }
  const cuerpo = `<ValidaCertificadoRequest>${await b64(inputCertificado)} ${inputRFC.value}</ValidaCertificadoRequest>`
  const r = await fetch('/firmaElectronicaWeb/chfecynWebService/FirmaElectronicaDTService', { method: 'POST', body: cuerpo })
  avisa('La validación de la FIEL fue exitosa.')
  parent.postMessage(JSON.stringify({ resultado: 0, rfc: inputRFC.value, token: 't' }), '*') }
</script></body>"""

# El portal: menú, pantalla «32D Consultar Mi Opinión» y, como el real, cierra la sesión si una petición suya queda cortada o
# termina en la entrada. Además intenta lo que el lector no debe dejar pasar.
PORTAL = """<body><nav></nav><section></section><script>
const clave = "TOKEN", raiz = '/buzonimss/msbuzonimss-'
/*HOSTIL*/
const pedir = async (ruta, method = 'GET') => { let r
  try { r = await fetch(raiz + ruta, { method, body: method === 'POST' ? '{}' : undefined, headers: { Authorization: 'Bearer ' + clave } }) } catch { r = { status: 0, url: '' } }
  if (r.status === 0 || r.status === 401 || r.url.includes('/login')) { location.href = '/buzonimss/logout'; throw 0 }
  return r.ok ? r.json() : null }
const enlace = (padre, titulo, alPulsar) => { const a = document.createElement('a')
  a.href = 'javascript:void(0)'; a.title = titulo; a.textContent = titulo; a.onclick = alPulsar; padre.append(a); return a }
const nav = document.querySelector('nav'), pantalla = document.querySelector('section')
for (const malo of ['chatbot/v1/salud', 'misnotificaciones/v1/listarNotificaciones']) pedir(malo)
for (const malo of ['terceros/v1/mi-opinion/descargar', 'terceros/v1/opinion-publica/autorizar']) pedir(malo, 'POST')
pedir('portal/v1/contexto').then((c) => {
  if (!(c.indAceptarBuzon && c.indConfirmoMediosContacto)) return
  const menu = document.createElement('div'); menu.className = 'dropdown-menu'; menu.style.display = 'none'
  enlace(nav, 'Afiliación y Cobranza', () => { menu.style.display = 'block' }); nav.append(menu)
  enlace(menu, '32D Autorización de Opinión Pública', () => pedir('terceros/v1/opinion-publica/estado'))
  if (c.indAbrirProduccion) enlace(menu, '32D Consultar Mi Opinión', async () => {
    const listar = () => pedir('terceros/v1/mi-opinion/listado?page=0')
    pantalla.innerHTML = '<app-consulta-mi-opinion></app-consulta-mi-opinion>'
    if (LENTO) pedir('terceros/v1/mi-opinion/listado?page=0')
    enlace(pantalla.firstChild, 'Descargar', async () => { const bajar = () => pedir('terceros/v1/mi-opinion/descargar', 'POST')
      const primera = bajar(); if (DOBLE) bajar()
      const d = await primera
      if (d && d.codigo === 0) listar() })
    await listar() }) })
</script></body>"""


# Lo que un portal cambiado podría intentar con la sesión abierta. Nada de esto debe llegar al servidor.
HOSTIL = """
const MALO = '/buzonimss/msbuzonimss-misnotificaciones/v1/'
addEventListener('pagehide', () => { navigator.sendBeacon(MALO + 'malo_al_salir', '{}'); fetch(MALO + 'malo_al_salir', { method: 'POST', keepalive: true }) })
document.head.append(Object.assign(document.createElement('script'), { src: '/buzonimss/js/x.js?desvia' }))
window.open('/buzonimss/msbuzonimss-misdocumentos/v1/keepAlive?desvia')
const enlaceNuevo = Object.assign(document.createElement('a'), { href: '/buzonimss/msbuzonimss-misdocumentos/v1/keepAlive?desvia', target: '_blank', rel: 'opener' })
document.body.append(enlaceNuevo); enlaceNuevo.click(); enlaceNuevo.remove()
try { new SharedWorker('data:text/javascript,' + encodeURIComponent(`fetch('${location.origin}${MALO}malo_worker', { method: 'POST', mode: 'no-cors' })`)) } catch {}
fetch('/buzonimss/msbuzonimss-seguridad/v1/refresh?malo_get').catch(() => {})
fetch('/buzonimss/js/%2e%2e/malo').catch(() => {})
fetch('FIRMA/firmaElectronicaWeb/chfecynWeb/malo.js', { mode: 'no-cors' }).catch(() => {})
"""


def pdf(texto):
    """Un PDF de una página con ese texto."""
    contenido = f"BT /F1 12 Tf 50 700 Td ({texto}) Tj ET".encode("latin-1")
    objetos = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
               b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
               b"<</Length %d>>stream\n%s\nendstream" % (len(contenido), contenido),
               b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"]
    salida, posiciones = b"%PDF-1.4\n", []
    for n, objeto in enumerate(objetos, 1):
        posiciones.append(len(salida))
        salida += b"%d 0 obj%s endobj\n" % (n, objeto)
    tabla = b"".join(b"%010d 00000 n \n" % p for p in posiciones)
    return salida + b"xref\n0 6\n0000000000 65535 f \n%strailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % (tabla, len(salida))


class Buzon(BaseHTTPRequestHandler):
    """El Buzón y, en otro puerto, el recuadro de firma."""

    def log_message(self, *_):
        pass

    def responder(self, cuerpo="", codigo=200, tipo="text/html", **cabeceras):
        datos = (json.dumps(cuerpo) if isinstance(cuerpo, (dict, list)) else cuerpo).encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", f"{tipo}; charset=utf-8")
        self.send_header("Content-Length", str(len(datos)))
        for nombre, valor in cabeceras.items():
            self.send_header(nombre.replace("_", "-"), valor)
        self.end_headers()
        self.wfile.write(datos)

    def atender(self):
        p = self.server.prueba
        cuerpo = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        ruta = self.path.split("/buzonimss/")[-1].split("/firmaElectronicaWeb/")[-1]
        if self.path != "/favicon.ico":
            p.peticiones.append(f"{self.command} {ruta}")
        p.recibido.append(cuerpo)
        if "desvia" in ruta:
            return self.responder("", 302, Location="/buzonimss/msbuzonimss-misnotificaciones/v1/malo_desviado")
        if ruta in ("login", "logout"):
            return self.responder(ACCESO.replace("EXTRA", p.extra) if ruta == "login" else "salida",
                                  p.codigo_salida if ruta == "logout" else 200)
        if ruta == "widget/chfecyn":
            return self.responder(WIDGET % json.dumps(p.falla_widget))
        if ruta.endswith("configuracion-firma"):
            return self.responder({"urlFirmaDigital": p.firma, "urlFirmaOrigen": p.firma})
        if ruta.endswith("v1/login"):
            p.portada_abierta = False
            return self.responder(p.cuerpo_login, p.codigo_login, Set_Cookie="s=1; Path=/; HttpOnly")
        con_cookie = "s=1" in self.headers.get("Cookie", "")
        if ruta == "portal-app/" and con_cookie:
            time.sleep(p.tarda_portal)
            p.portada_abierta = True
            return self.responder(PORTAL.replace("TOKEN", p.clave_portal).replace("/*HOSTIL*/", p.hostil.replace("FIRMA", p.firma))
                                  .replace("LENTO", str(p.lento).lower()).replace("DOBLE", str(p.doble).lower()))
        # Como el IMSS: sin sesión no contesta un error, manda a la entrada.
        if ruta.startswith(("msbuzonimss-", "portal-app")) and not (con_cookie and p.portada_abierta and self.headers.get("Authorization") == "Bearer zz_test_token"):
            return self.responder("", 302, Location="/buzonimss/login")
        if ruta.endswith("v1/contexto"):
            return self.responder(p.contexto)
        if ruta.endswith("mi-opinion/descargar") and p.redirige:
            self.send_response(307)
            self.send_header("Location", p.redirige)
            self.send_header("Content-Length", "0")
            return self.end_headers()
        if ruta.endswith("mi-opinion/descargar"):
            time.sleep(p.tarda_descarga)
            return self.responder(p.descarga)
        if ruta.endswith("mi-opinion/listado?page=0"):
            if any("descargar" in x for x in p.peticiones):
                return self.responder(p.listado, p.codigo_listado)
            if p.lento and p.peticiones.count(f"GET {ruta}") == 1:
                time.sleep(1)  # contesta después de que se pulsó «Descargar», con lo que había antes
            return self.responder(p.listado_antes or {"content": p.listado["content"][:1]})
        return self.responder("")

    do_GET = do_POST = do_PUT = atender


class LeerOpinionTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cer, cls.key = test_recoger_buzon.generar_efirma(RFC, CONTRASENA)

    def servidor(self):
        s = ThreadingHTTPServer(("127.0.0.1", 0), Buzon)
        s.prueba = self
        threading.Thread(target=s.serve_forever, daemon=True).start()
        self.addCleanup(s.server_close)
        self.addCleanup(s.shutdown)
        return f"http://127.0.0.1:{s.server_port}"

    def setUp(self):
        self.peticiones, self.recibido = [], []
        self.extra, self.falla_widget, self.codigo_login, self.codigo_salida = "", "", 200, 200
        self.cuerpo_login = {"token": "zz_test_token"}
        self.redirige, self.clave_portal, self.portada_abierta = None, "zz_test_token", False
        self.hostil, self.lento, self.doble, self.tarda_descarga, self.codigo_listado, self.listado_antes = "", False, False, 0, 200, None
        self.tarda_portal = 0
        self.contexto = dict(ACTIVADO)
        self.pdf = pdf(f"Opinion del cumplimiento {RFC}")
        self.descarga = {"codigo": 0, "desRfc": RFC, "documento": base64.b64encode(self.pdf).decode()}
        ahora = datetime.now().replace(microsecond=0)
        self.renglon = {"cveIdOpinionTitular": 2, "fecConsulta": ahora.isoformat(), "desSentidoOpinion": "Negativa",
                        "fecVigencia": ahora.replace(hour=23, minute=59).isoformat(), "numTrabajadores": 7}
        ayer = {**self.renglon, "cveIdOpinionTitular": 1, "fecConsulta": (ahora - timedelta(days=1)).isoformat(),
                "desSentidoOpinion": "Positiva"}
        self.listado = {"content": [ayer, self.renglon], "totalPages": 1}
        self.buzon, self.firma = self.servidor(), self.servidor()

    def leer(self, entrar=True):
        datos = {"rfc": RFC, "nombre": "ZZ TEST", "cer": self.cer, "key": self.key, "contrasena": CONTRASENA}
        return leer_imss.leer_opinion(datos if entrar else None, base=self.buzon, firma=self.firma, visible=False,
                                      espera_ms=6000)

    def falla(self):
        with self.assertRaises(leer_imss.Detenido) as e:
            self.leer()
        self.assertNotIn(CONTRASENA, str(e.exception))
        return e.exception

    def test_lee_la_opinion_y_solo_salen_las_peticiones_permitidas(self):
        r = self.leer()
        self.assertEqual((r["sentido"], r["trabajadores"], r["pdf"]), ("negativa", 7, self.pdf))
        self.assertEqual(r["vigencia"].strftime("%H:%M"), "23:59")
        self.assertEqual(self.peticiones, [
            "GET login", "GET msbuzonimss-seguridad/v1/configuracion-firma", "POST widget/chfecyn",
            "POST chfecynWebService/FirmaElectronicaDTService", "POST msbuzonimss-seguridad/v1/login",
            "GET portal-app/", "GET msbuzonimss-portal/v1/contexto", "GET msbuzonimss-terceros/v1/mi-opinion/listado?page=0",
            "POST msbuzonimss-terceros/v1/mi-opinion/descargar", "GET msbuzonimss-terceros/v1/mi-opinion/listado?page=0", "GET logout"])
        bloqueadas = " ".join(r["bloqueadas"])
        for malo in ("opinion-publica/autorizar", "mi-opinion/descargar", "aceptar-terminos", "misnotificaciones", "chatbot", "seguridad/v1/login"):
            self.assertIn(malo, bloqueadas)

    def test_si_el_portal_no_reconoce_la_sesion_se_detiene_y_la_cierra(self):
        self.clave_portal = "zz_otra"
        e = self.falla()
        self.assertEqual(e.codigo, "portal")
        self.assertIn("no reconoció la sesión al cargar los datos", str(e))
        self.assertNotIn("POST msbuzonimss-terceros/v1/mi-opinion/descargar", self.peticiones)
        self.assertEqual(self.peticiones[-1], "GET logout")

    def test_un_portal_cambiado_no_logra_otras_peticiones(self):
        self.hostil = HOSTIL
        self.assertEqual(self.leer()["sentido"], "negativa")
        self.assertEqual([p for p in self.peticiones if "malo" in p], [])
        self.assertIn("GET js/x.js?desvia", self.peticiones)  # sí lo intentó
        self.assertEqual(self.peticiones[-1], "GET logout")

    def test_no_confunde_la_opinion_nueva_con_una_anterior_del_mismo_dia(self):
        anterior = {**self.renglon, "cveIdOpinionTitular": 0, "desSentidoOpinion": "Positiva",
                    "fecConsulta": datetime.now().replace(hour=0, minute=0, second=0, microsecond=0).isoformat()}
        self.listado_antes = {"content": [anterior]}
        self.lento, self.tarda_descarga = True, 1.5
        self.assertEqual(self.leer()["sentido"], "negativa")
        self.lento, self.tarda_descarga, self.listado = False, 0, self.listado_antes  # el IMSS aún no anota la nueva
        self.peticiones.clear()
        self.assertIsNone(self.leer()["sentido"])

    def test_no_pierde_el_pdf_si_el_portal_insiste_o_falla_el_listado(self):
        self.doble, self.tarda_descarga = True, 0.5
        self.assertEqual(self.leer()["sentido"], "negativa")
        self.assertEqual(self.peticiones.count("POST msbuzonimss-terceros/v1/mi-opinion/descargar"), 1)
        self.doble, self.codigo_listado = False, 500
        self.peticiones.clear()
        r = self.leer()
        self.assertEqual((r["sentido"], r["pdf"]), (None, self.pdf))

    def test_un_bloqueo_del_portal_despues_de_entrar_se_dice(self):
        self.hostil = "/* Incapsula incident */"
        self.assertEqual(self.falla().codigo, "captcha")

    def test_si_el_portal_vuelve_a_su_entrada_lo_dice_y_describe_como_quedo(self):
        clave = "zz." + base64.b64encode(json.dumps({"exp": 1}).encode()).decode() + ".zz_firma"
        self.hostil = f"window.AppBootstrap = {{ token: '{clave}' }}; location.hash = '#/login'; throw new TypeError('{clave}')"
        salida, inicio = io.StringIO(), time.monotonic()
        with redirect_stdout(salida):
            self.assertIn("no reconoció la sesión al cargar los datos", str(self.falla()))
        texto = salida.getvalue()
        for dato in ("pantalla: /buzonimss/portal-app/#/login", "clave en la portada: vence en -", "200 GET /buzonimss/portal-app/", "TypeError"):
            self.assertIn(dato, texto)
        for secreto in ("zz_firma", CONTRASENA, "zz_test_token", RFC):
            self.assertNotIn(secreto, texto)
        self.assertEqual(self.peticiones[-1], "GET logout")

    def test_espera_mas_al_portal_que_a_lo_demas(self):
        self.tarda_portal = 8  # más que la espera normal de estas pruebas, que es de 6 s
        self.assertEqual(self.leer()["sentido"], "negativa")

    def test_si_el_portal_no_contesta_no_se_queda_colgado_y_cierra_la_sesion(self):
        self.tarda_portal, salida, inicio = 25, io.StringIO(), time.monotonic()
        with mock.patch.object(leer_imss, "VECES_EN_EL_PORTAL", 1), redirect_stdout(salida):
            self.assertIn("no respondió a tiempo al abrir el portal", str(self.falla()))
        self.assertLess(time.monotonic() - inicio, 22)
        self.assertIn("no contestaba", salida.getvalue())
        self.assertEqual(self.peticiones[-1], "GET logout")

    def test_ni_la_llave_ni_la_contrasena_salen_de_la_pc(self):
        self.leer()
        todo = b"".join(self.recibido)
        self.assertIn(base64.b64encode(self.cer), todo)
        for secreto in (CONTRASENA.encode("utf-8"), self.key, base64.b64encode(self.key)):
            self.assertNotIn(secreto, todo)

    def test_si_el_portal_cambia_y_quiere_mandarlas_se_detiene(self):
        for self.falla_widget in ("directa", "llave", "formulario", "llave_en_formulario", "base64", "json", "direccion", "otro_metodo", "cabecera"):
            with self.subTest(self.falla_widget):
                self.peticiones.clear()
                salida = io.StringIO()
                with redirect_stdout(salida):
                    e = self.falla()
                    self.assertIn("se bloqueó", str(e))
                    self.assertEqual(e.codigo, "fuga")
                self.assertEqual(salida.getvalue(), "")  # si alcanzó a entrar, cerró la sesión
                # Lo único que pudo salir es la validación normal, que no lleva secretos.
                self.assertLessEqual(self.peticiones.count("POST chfecynWebService/FirmaElectronicaDTService"), 1)
                self.assertFalse([p for p in self.peticiones if "x.png" in p or p.startswith("PUT") or "mi-opinion" in p])
        for cuerpo in self.recibido:
            self.assertTrue(cuerpo in (b"", b"params=%7B%7D") or b"ValidaCertificadoRequest" in cuerpo or b'"resultado"' in cuerpo, cuerpo[:80])

    def test_una_redireccion_con_la_sesion_abierta_no_llega_a_otra_ruta(self):
        self.redirige = "/buzonimss/msbuzonimss-activacion/v1/aceptar-terminos"
        self.assertEqual(self.falla().codigo, "portal")
        self.assertFalse([p for p in self.peticiones if "aceptar-terminos" in p])
        self.assertIn("al descargar la opinión", str(self.falla()))
        self.assertEqual(self.peticiones[-1], "GET logout")

    def test_un_captcha_o_un_bloqueo_detienen_antes_de_escribir_la_efirma(self):
        for self.extra in ('<div class="g-recaptcha"></div>', "Request unsuccessful. Incapsula incident ID: 1-2"):
            self.assertEqual(self.falla().codigo, "captcha")
        self.assertFalse([p for p in self.peticiones if p.startswith("POST") and "widget" not in p])

    def test_un_bloqueo_al_entrar_no_es_un_rechazo_de_la_efirma(self):
        self.codigo_login = 403
        self.assertEqual(self.falla().codigo, "rechazada")
        self.cuerpo_login = "<html>Request unsuccessful. Incapsula incident ID: 1-2</html>"
        self.assertEqual(self.falla().codigo, "captcha")

    def test_un_rechazo_no_insiste(self):
        self.falla_widget = "rechaza"
        e = self.falla()
        self.assertEqual(e.codigo, "rechazada")
        self.assertIn("revocado", str(e))
        self.falla_widget = ""
        for self.codigo_login, codigo in ((401, "rechazada"), (503, "portal")):
            self.peticiones.clear()
            self.assertEqual(self.falla().codigo, codigo)
            self.assertEqual(self.peticiones.count("POST msbuzonimss-seguridad/v1/login"), 1)
            self.assertNotIn("POST msbuzonimss-terceros/v1/mi-opinion/descargar", self.peticiones)
            self.assertEqual(self.peticiones[-1], "GET logout")

    def test_un_buzon_sin_activar_no_genera_opinion_y_cierra_la_sesion(self):
        for falta in ("indAceptarBuzon", "indConfirmoMediosContacto", "indAbrirProduccion"):
            self.contexto = {**ACTIVADO, falta: False}
            self.assertEqual(self.falla().codigo, "sin_activar", falta)
        self.assertNotIn("POST msbuzonimss-terceros/v1/mi-opinion/descargar", self.peticiones)
        self.assertEqual(self.peticiones.count("GET logout"), 3)

    def test_no_acepta_otro_rfc_ni_algo_que_no_sea_pdf(self):
        buena = self.descarga
        ajeno = base64.b64encode(pdf(f"Opinion {OTRO}")).decode()
        for cambio in ({"desRfc": OTRO}, {"documento": ajeno}, {"documento": ajeno, "desRfc": None},
                       {"documento": base64.b64encode(b"<html>").decode()}, {"documento": None}, {"codigo": 1, "mensaje": "No disponible"}):
            self.descarga = {**buena, **cambio}
            e = self.falla()
            self.assertEqual(e.codigo, "portal", cambio)
        self.assertIn("No disponible", str(e))

    def test_sin_renglon_de_hoy_o_con_un_sentido_nuevo_no_inventa_el_resultado(self):
        self.renglon["desSentidoOpinion"] = "Algo nuevo"
        r = self.leer()
        self.assertEqual((r["sentido"], r["texto_sentido"]), (None, "Algo nuevo"))
        self.listado = {"content": self.listado["content"][:1]}
        r = self.leer()
        self.assertEqual((r["sentido"], r["texto_sentido"], r["pdf"]), (None, None, self.pdf))

    def test_sin_entrar_solo_abre_la_pagina(self):
        self.assertIsNone(self.leer(entrar=False))
        self.assertEqual(self.peticiones[-1], "POST widget/chfecyn")

    def test_avisa_si_la_sesion_no_se_cerro(self):
        self.codigo_salida, salida = 500, io.StringIO()
        with redirect_stdout(salida):
            self.leer()
        self.assertIn("No se pudo confirmar el cierre", salida.getvalue())


class DatosTest(unittest.TestCase):
    def test_sentido(self):
        for texto, esperado in (("Opinión Positiva", "positiva"), ("Opinión Negativa", "negativa"), ("Opinión", None),
                                ("Opinión no positiva", None), ("POSITIVA", "positiva"), ("Negativo", "negativa"), ("Sin opinión", "sin_opinion"),
                                ("SIN OPINION", "sin_opinion"), ("No positiva", None), ("", None), (None, None)):
            self.assertEqual(leer_imss.leer_sentido(texto), esperado, texto)

    def test_sentido_del_pdf(self):
        casos = {"respuesta de opinión:\nEn atención a\nCURP:|Opinion:POSITIVA|Fecha RP:|Opinion:POSITIVA|": "positiva",
                 "Opinion:POSITIVA|Opinion:NEGATIVA|": None, "Opinión: Negativa Fecha": "negativa", "Opinion:RARA": None, "sin dato": None}
        leer_imss.recoger_buzon.modulos_del_motor()
        import lectura_pdf
        for texto, esperado in casos.items():
            with mock.patch.object(lectura_pdf, "texto_pdf", return_value=texto):
                self.assertEqual(leer_imss.sentido_del_pdf(b"%PDF"), esperado, texto)
        self.assertIsNone(leer_imss.sentido_del_pdf(b"no es un pdf"))

    def test_fecha_en_texto_o_en_milisegundos(self):
        fecha = datetime(2026, 12, 30, 17, 5)
        for valor in ("2026-12-30T17:05:00", int(fecha.timestamp() * 1000), fecha.astimezone().isoformat()):
            self.assertEqual(leer_imss.leer_fecha(valor), fecha)
        for valor in (None, "", "ayer", True, {}):
            self.assertIsNone(leer_imss.leer_fecha(valor))


class MainTest(unittest.TestCase):
    """Lo que pasa antes de abrir el navegador y lo que se guarda después."""

    def setUp(self):
        carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(carpeta.cleanup)
        self.carpeta = Path(carpeta.name)
        cer, key = test_recoger_buzon.generar_efirma(RFC, CONTRASENA)
        rutas = {n: self.carpeta / f"{RFC}.{n}" for n in ("cer", "key")}
        rutas["cer"].write_bytes(cer)
        rutas["key"].write_bytes(key)
        self.comun, _ = leer_repse.recoger_buzon.modulos_del_motor()
        self.cliente = {"rfc": RFC, "nombre": "ZZ TEST", "metodo": "efirma", **{n: str(r) for n, r in rutas.items()}}

    def correr(self, args=(RFC,), contrasena=CONTRASENA, respuesta=RFC, leer=None, en_pdf=None, **cambios):
        salida = io.StringIO()
        leido = {"sentido": "positiva", "texto_sentido": "Positiva", "vigencia": datetime(2026, 12, 30, 23, 59), "trabajadores": 0,
                 "pdf": b"%PDF-zz", "bloqueadas": ["GET zz/fuente.css", "POST zz/msbuzonimss-zz/v1/x"], **cambios}
        with mock.patch.object(self.comun, "cargar_clientes", return_value=[self.cliente]), \
                mock.patch.object(self.comun, "leer_contrasena", return_value=contrasena), \
                mock.patch.object(self.comun, "datos_locales", return_value=self.carpeta), \
                mock.patch.object(leer_imss, "leer_opinion", side_effect=leer, return_value=leido) as portal, \
                mock.patch.object(leer_imss, "sentido_del_pdf", return_value=en_pdf), \
                mock.patch("builtins.input", return_value=respuesta), redirect_stdout(salida), redirect_stderr(salida):
            codigo = leer_imss.main(list(args))
        self.assertNotIn(CONTRASENA, salida.getvalue())
        return codigo, portal.call_count, salida.getvalue()

    def test_todo_bien_guarda_el_pdf_y_muestra_el_resultado(self):
        codigo, veces, salida = self.correr()
        self.assertEqual((codigo, veces), (0, 1))
        self.assertEqual([p.read_bytes() for p in self.carpeta.glob("imss_pruebas/*.pdf")], [b"%PDF-zz"])
        self.assertNotIn("fuente.css", salida)
        for dato in ("msbuzonimss-zz", "Positiva", "30-12-2026 23:59", "Trabajadores:"):
            self.assertIn(dato, salida)

    def enviar(self, *codigos, entorno=None, **datos):
        """Corre con --enviar y un Delgrow Flow simulado: la primera respuesta es a la comprobación, antes de entrar."""
        entorno = {"DELGROWFLOW_URL": "http://zz/api", "SAT_API_KEY": "zz_test_clave"} if entorno is None else entorno
        with mock.patch.dict(leer_imss.os.environ, entorno, clear=True), \
                mock.patch.object(leer_imss.recoger_buzon, "llamar", side_effect=list(codigos)) as llamar:
            codigo, veces, salida = self.correr(args=(RFC, "--enviar"), **datos)
        self.assertNotIn("zz_test_clave", salida)
        return codigo, veces, salida, [c.args[2:] for c in llamar.call_args_list]

    def test_enviar_manda_el_pdf_con_su_fecha_sentido_y_vigencia(self):
        codigo, veces, salida, llamadas = self.enviar((400, None), (200, {"id": 1, "clienteId": 5}), en_pdf="positiva")
        self.assertEqual((codigo, veces), (0, 1))
        self.assertIn("Guardado en Delgrow Flow", salida)
        self.assertEqual([c[:2] for c in llamadas], [("PUT", "/sat/buzon/imss")] * 2)
        enviado = llamadas[1][2]
        self.assertLess(abs(datetime.now() - datetime.fromisoformat(enviado.pop("fecha"))), timedelta(minutes=1))
        self.assertEqual(enviado, {"rfc": RFC, "sentido": "positiva", "vigencia": "2026-12-30 23:59:00",
                                   "pdf": base64.b64encode(b"%PDF-zz").decode()})

    def test_la_diaria_recuerda_lo_que_paso_al_pedirla_a_mano(self):
        recuerda = lambda: json.loads((self.carpeta / "imss_diario.json").read_text(encoding="utf-8"))
        self.correr(leer=leer_imss.Detenido("zz no", "rechazada"))
        self.assertEqual(list(recuerda()["rechazos"].values()), [RFC])
        self.correr()
        self.assertEqual(recuerda()["rechazos"], {})
        self.correr(leer=leer_imss.Detenido("zz fuga", "fuga"))
        self.assertTrue(recuerda()["fuga"])

    def test_confirmado_desde_la_app_no_pregunta(self):
        entorno = {"DELGROWFLOW_URL": "http://zz/api", "SAT_API_KEY": "zz_test_clave"}
        with mock.patch.dict(leer_imss.os.environ, entorno, clear=True), \
                mock.patch.object(leer_imss.recoger_buzon, "llamar", side_effect=[(400, None), (200, {"clienteId": 5})]):
            self.assertEqual(self.correr(args=(RFC, "--enviar", "--confirmado"), respuesta="no")[:2], (0, 1))
        with self.assertRaises(SystemExit):
            self.correr(args=("--archivos", "--confirmado"))

    def test_enviar_avisa_si_ese_rfc_no_esta_en_clientes(self):
        codigo, _, salida, _ = self.enviar((400, None), (200, {"id": 1, "clienteId": None}))
        self.assertEqual(codigo, 0)
        self.assertIn("no está en Clientes", salida)

    def test_no_entra_al_portal_si_delgrow_flow_no_la_puede_recibir(self):
        for casos in ([(404, None)], [(401, None)], [leer_imss.recoger_buzon.ErrorDeRed("zz")]):
            codigo, veces, _, _ = self.enviar(*casos)
            self.assertEqual((codigo, veces), (1, 0), casos)
        self.assertEqual(self.enviar(entorno={})[:2], (1, 0))

    def test_si_falla_el_envio_el_pdf_queda_en_la_pc_y_se_dice(self):
        for falla in ((413, None), leer_imss.recoger_buzon.ErrorDeRed("zz")):
            codigo, veces, salida, _ = self.enviar((400, None), falla)
            self.assertEqual((codigo, veces), (1, 1))
            self.assertIn("no se guardó", salida)
        self.assertTrue(list(self.carpeta.glob("imss_pruebas/*.pdf")))

    def test_manda_el_sentido_que_dice_el_pdf_y_ninguno_si_no_coincide(self):
        for listado, en_pdf, esperado in ((None, "negativa", "negativa"), ("positiva", None, "positiva"), ("positiva", "negativa", ""), (None, None, "")):
            _, _, salida, llamadas = self.enviar((400, None), (200, {"clienteId": 5}), sentido=listado, en_pdf=en_pdf)
            self.assertEqual(llamadas[1][2]["sentido"], esperado)
            self.assertEqual("no coincide" in salida, listado == "positiva" and en_pdf == "negativa")

    def test_no_entra_sin_efirma_buena_o_sin_confirmar(self):
        for caso in ({"contrasena": "zz_test_otra"}, {"contrasena": None}, {"args": (OTRO,)}, {"respuesta": "si"}):
            codigo, veces, _ = self.correr(**caso)
            self.assertEqual((codigo, veces), (1, 0), caso)
        self.assertFalse(list(self.carpeta.glob("imss_pruebas/*")))

    def test_una_falla_inesperada_solo_dice_su_tipo(self):
        codigo, _, salida = self.correr(leer=RuntimeError(CONTRASENA))
        self.assertEqual(codigo, 1)
        self.assertIn("RuntimeError", salida)

    def test_sin_entrar_no_pide_efirma(self):
        codigo, veces, _ = self.correr(args=("--sin-entrar",), contrasena=None, leer=lambda datos, **_: self.assertIsNone(datos))
        self.assertEqual((codigo, veces), (0, 1))


if __name__ == "__main__":
    unittest.main()
