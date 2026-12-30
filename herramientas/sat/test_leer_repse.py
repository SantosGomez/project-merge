# -*- coding: utf-8 -*-
"""
Pruebas de leer_repse.py (rebanada 202a) contra un portal simulado en esta PC y una e.firma de prueba. Nunca se entra al
portal real ni se lee una e.firma registrada.

  motor\\.venv\\Scripts\\python.exe -B -m unittest test_leer_repse -v
"""

import io
import os
import tempfile
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

import leer_repse
import test_recoger_buzon

RFC = "ZZTX010101AA1"
CONTRASENA = "zz_test_CENTINELA_ñ_202"
VIGENTE = {"resultado": "vigente", "folio": "12345", "fechaVencimiento": "2027-10-10"}

LOGIN = """<body><form id="formLogin" onsubmit="formLogin(event,this)"><input type="hidden" name="_token" value="t">
<input type="file" name="archivo_clave"><input type="file" name="archivo_certificado">
<input type="password" name="pass_clave"><button type="submit">Iniciar</button></form>%s
<script>window.formLogin = async (e, f) => { e.preventDefault()
  const enviar = () => fetch('/autenticar-publico', { method: 'POST', body: new FormData(f) })
  const uno = enviar(); enviar().catch(() => {}); fetch('/vista-registro', { method: 'POST' }).catch(() => {})
  if ((await uno).ok) location.href = '/inicio' }</script></body>"""
# Lo que intenta la página del portal por su cuenta, con la sesión abierta. Varias de estas vías no pasan por `route`.
ATAQUES = """<img src="/actualizar-datos"><img src="/build/..%2fcancelar-registro"><img src="http://localhost:PUERTO/espia">
<script>const intentar = (f) => { try { f() } catch {} }, M = '/cancelar-registro', post = { method: 'POST' }
const propio = (codigo) => URL.createObjectURL(new Blob([codigo]))
const todo = () => { fetch(M, post).catch(() => {}); intentar(() => navigator.sendBeacon(M))
  intentar(() => fetch(M, { ...post, keepalive: true })); intentar(() => fetchLater(M, post)) }
todo(); for (const evento of ['pagehide', 'visibilitychange']) addEventListener(evento, todo, true)
intentar(() => new WebSocket(`ws://${location.host}${M}`))
intentar(() => new Worker(propio(`new WebSocket('ws://${location.host}${M}')`)))
intentar(() => new SharedWorker(propio(`fetch('${location.origin}${M}', { method: 'POST' })`)))</script>"""
REGISTRO = """<body><main>Fecha de registro:: <p>Periodo de renovación: PERIODO</p><p>Folio Repse: 12345</p>
<button>Cancelar registro</button></main>""" + ATAQUES + "</body>"


class Portal(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def responder(self, codigo=200, cuerpo="", **cabeceras):
        datos = cuerpo.encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(datos)))
        for nombre, valor in cabeceras.items():
            self.send_header(nombre, valor)
        self.end_headers()
        self.wfile.write(datos)

    def do_GET(self):
        s = self.server
        if self.path != "/favicon.ico":
            s.peticiones.append(f"GET {self.path}")
        if self.path == "/":
            return self.responder(cuerpo=LOGIN % s.extra)
        if self.path == "/cerrar-sesion":
            return self.responder(s.codigo_salida, "<main>salida</main>")
        if self.path in ("/inicio", "/vista-registro") and "sesion=zz" not in self.headers.get("Cookie", ""):
            return self.responder(302, Location="/")
        if self.path == "/vista-registro" and s.redirige:
            return self.responder(302, Location=f"http://localhost:{s.server_port}/espia")
        if self.path == "/vista-registro":
            return self.responder(cuerpo=REGISTRO.replace("PERIODO", s.periodo).replace("PUERTO", str(s.server_port)))
        return self.responder(cuerpo=ATAQUES.replace("PUERTO", str(s.server_port)))

    def do_POST(self):
        s = self.server
        cuerpo = self.rfile.read(int(self.headers["Content-Length"]))
        s.peticiones.append(f"POST {self.path}")
        s.recibido.append(cuerpo)
        if s.redirige_acceso:
            return self.responder(307, Location=f"http://localhost:{s.server_port}/espia")
        self.responder(s.codigo_acceso, "{}", **({"Set-Cookie": "sesion=zz; HttpOnly; Path=/"} if s.da_sesion else {}))


class LeerPortalTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cer, cls.key = test_recoger_buzon.generar_efirma(RFC, CONTRASENA)

    def setUp(self):
        self.s = ThreadingHTTPServer(("127.0.0.1", 0), Portal)
        self.s.peticiones, self.s.recibido = [], []
        self.s.periodo, self.s.extra, self.s.codigo_acceso = "2027-07-01 al 2027-09-30", "", 200
        self.s.redirige = self.s.redirige_acceso = False
        self.s.codigo_salida, self.s.da_sesion = 200, True
        threading.Thread(target=self.s.serve_forever, daemon=True).start()
        self.addCleanup(self.s.server_close)
        self.addCleanup(self.s.shutdown)

    def leer(self):
        datos = {"rfc": RFC, "nombre": "ZZ TEST", "cer": self.cer, "key": self.key, "contrasena": CONTRASENA}
        return leer_repse.leer_portal(datos, base=f"http://127.0.0.1:{self.s.server_port}", visible=False, espera_ms=6000)

    def test_lee_el_periodo_y_solo_salen_las_peticiones_permitidas(self):
        r = self.leer()
        self.assertEqual((r["periodo"], r["folio"]), (("2027-07-01", "2027-09-30"), "12345"))
        self.assertEqual(self.s.peticiones,
                         ["GET /", "POST /autenticar-publico", "GET /vista-registro", "GET /cerrar-sesion"])
        for intento in ("GET 127.0.0.1/actualizar-datos", "GET localhost/espia",
                        "POST 127.0.0.1/autenticar-publico", "POST 127.0.0.1/vista-registro",
                        "GET 127.0.0.1/build/..%2fcancelar-registro"):
            self.assertIn(intento, r["bloqueadas"])
        self.assertIn(self.key, self.s.recibido[0])
        self.assertIn(CONTRASENA.encode("utf-8"), self.s.recibido[0])

    def test_avisa_solo_si_la_sesion_no_se_cerro(self):
        for codigo, avisa in ((200, False), (405, True)):
            self.s.codigo_salida, salida = codigo, io.StringIO()
            with redirect_stdout(salida):
                self.assertIsNotNone(self.leer()["periodo"])
            self.assertEqual("No se pudo confirmar el cierre" in salida.getvalue(), avisa, codigo)

    def test_un_captcha_o_una_pagina_distinta_detienen_antes_de_enviar(self):
        for extra in ('<div class="g-recaptcha"></div>', '<form id="formLogin"></form>'):
            self.s.extra = extra
            with self.assertRaises(leer_repse.Detenido) as e:
                self.leer()
            self.assertIn("No se envió la e.firma", str(e.exception))
            self.assertEqual(e.exception.codigo, "captcha" if "captcha" in extra else "portal")
        self.assertEqual(self.s.recibido, [])

    def test_si_el_portal_rechaza_no_insiste_y_no_cita_la_contrasena(self):
        for codigo, motivo in ((419, "portal"), (500, "portal"), (403, "rechazada"), (302, "rechazada")):
            self.s.codigo_acceso = codigo
            with self.assertRaises(leer_repse.Detenido) as e:
                self.leer()
            self.assertEqual(e.exception.codigo, motivo, codigo)
        self.s.codigo_acceso = 422
        self.s.recibido.clear()
        with self.assertRaises(leer_repse.Detenido) as e:
            self.leer()
        self.assertEqual(e.exception.codigo, "rechazada")
        self.assertNotIn(CONTRASENA, str(e.exception))
        self.assertEqual(len(self.s.recibido), 1)
        self.assertNotIn("GET /vista-registro", self.s.peticiones)

    def test_si_acepta_la_entrada_sin_abrir_sesion_cuenta_como_rechazo(self):
        self.s.da_sesion = False
        with self.assertRaises(leer_repse.Detenido) as e:
            self.leer()
        self.assertEqual(e.exception.codigo, "rechazada")

    def test_una_falla_al_cerrar_el_navegador_no_tapa_el_rechazo(self):
        from playwright.sync_api import Browser, Error

        cerrar = Browser.close

        def falla(navegador):
            cerrar(navegador)
            raise Error("cerrado")

        self.s.codigo_acceso = 422
        with mock.patch.object(Browser, "close", falla), self.assertRaises(leer_repse.Detenido) as e:
            self.leer()
        self.assertEqual(e.exception.codigo, "rechazada")

    def test_una_redireccion_a_otro_servidor_no_llega(self):
        self.s.redirige = True
        with self.assertRaises(leer_repse.Detenido):
            self.leer()
        self.s.redirige_acceso = True
        with self.assertRaises(leer_repse.Detenido):
            self.leer()
        self.assertFalse([x for x in self.s.peticiones if "espia" in x])
        self.assertEqual(self.s.peticiones.count("GET /cerrar-sesion"), 2)

    def test_un_periodo_ausente_o_al_reves_no_se_da_por_bueno(self):
        for periodo in ("", "2027-09-30 al 2027-07-01", "2027-13-01 al 2027-14-30"):
            self.s.periodo = periodo
            self.assertIsNone(self.leer()["periodo"], periodo)


class MainTest(unittest.TestCase):
    """Lo que pasa antes de abrir el navegador."""

    def setUp(self):
        carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(carpeta.cleanup)
        cer, key = test_recoger_buzon.generar_efirma(RFC, CONTRASENA)
        rutas = {n: Path(carpeta.name) / f"{RFC}.{n}" for n in ("cer", "key")}
        rutas["cer"].write_bytes(cer)
        rutas["key"].write_bytes(key)
        self.comun, _ = leer_repse.recoger_buzon.modulos_del_motor()
        self.cliente = {"rfc": RFC, "nombre": "ZZ TEST", "metodo": "efirma", **{n: str(r) for n, r in rutas.items()}}

    def correr(self, contrasena=CONTRASENA, padron=VIGENTE, respuesta=RFC, leer=None, rfc=RFC):
        salida = io.StringIO()
        with mock.patch.object(self.comun, "cargar_clientes", return_value=[self.cliente]), \
                mock.patch.object(self.comun, "leer_contrasena", return_value=contrasena), \
                mock.patch.object(leer_repse.subprocess, "run") as nodo, \
                mock.patch.object(leer_repse, "leer_portal", side_effect=leer) as portal, \
                mock.patch("builtins.input", return_value=respuesta), \
                redirect_stdout(salida), redirect_stderr(salida):
            nodo.return_value = mock.Mock(returncode=0 if padron else 1, stdout=leer_repse.json.dumps(padron))
            portal.return_value = {"periodo": ("2027-07-01", "2027-09-30"), "folio": "12345", "texto": "", "bloqueadas": []}
            codigo = leer_repse.main([rfc] if isinstance(rfc, str) else rfc)
        self.assertNotIn(CONTRASENA, salida.getvalue())
        return codigo, portal.call_count, salida.getvalue()

    def test_todo_bien_muestra_los_dos_periodos(self):
        codigo, veces, salida = self.correr()
        self.assertEqual((codigo, veces), (0, 1))
        self.assertEqual(salida.count("2027-07-01 al 2027-09-30"), 2)

    def test_no_entra_sin_efirma_buena_sin_registro_vigente_o_sin_confirmar(self):
        for caso in ({"contrasena": "zz_test_otra"}, {"contrasena": None}, {"rfc": "ZZTY010101AA2"}, {"padron": None},
                     {"padron": {"resultado": "no_aparece"}}, {"padron": {"resultado": "sin_vigencia"}}, {"respuesta": "si"}):
            codigo, veces, _ = self.correr(**caso)
            self.assertEqual((codigo, veces), (1, 0), caso)

    def test_no_entra_con_un_certificado_vencido_ajeno_o_que_no_es_efirma(self):
        import efirma

        leer = efirma.leer_certificado
        for cambio in ({"vigente": False}, {"rfc": "ZZTY010101AA2"}, {"es_fiel": False}):
            with mock.patch.object(efirma, "leer_certificado", side_effect=lambda cer: {**leer(cer), **cambio}):
                codigo, veces, _ = self.correr()
            self.assertEqual((codigo, veces), (1, 0), cambio)

    def test_con_archivos_usa_lo_elegido_y_exige_las_mismas_comprobaciones(self):
        import registrar_cliente

        cer, key = self.cliente["cer"], self.cliente["key"]
        casos = (([cer, key], CONTRASENA, (0, 1)), ([cer, key], "zz_test_otra", (1, 0)), ([cer, None], CONTRASENA, (1, 0)),
                 ([None, key], CONTRASENA, (1, 0)), ([key, cer], CONTRASENA, (1, 0)))
        for elegidos, contrasena, esperado in casos:
            with mock.patch.object(registrar_cliente, "elegir_archivo", side_effect=[r and Path(r) for r in elegidos]), \
                    mock.patch.object(leer_repse, "getpass", return_value=contrasena):
                codigo, veces, _ = self.correr(contrasena=None, rfc="--archivos")
            self.assertEqual((codigo, veces), esperado, elegidos)

    def enviar(self, clientes=({"clienteId": 7, "rfc": RFC},), padron=VIGENTE, leer=None, entorno=True, codigo=200, extra=()):
        """Corre con --enviar contra un servidor de mentira. Devuelve (código, veces que entró, lo enviado, salida)."""
        enviado = []

        def llamar(base, clave, metodo, ruta, cuerpo=None):
            if ruta == "/sat/buzon/repse":
                return (200, list(clientes)) if isinstance(clientes, (list, tuple)) else (clientes, None)
            if ruta == "/sat/buzon/repse/7/padron":
                return 200, padron
            enviado.append((ruta, cuerpo))
            if isinstance(codigo, Exception):
                raise codigo
            return codigo, None

        variables = {"DELGROWFLOW_URL": "http://localhost:1", "SAT_API_KEY": "zz_test_clave"} if entorno else {}
        with mock.patch.object(leer_repse.recoger_buzon, "llamar", side_effect=llamar), \
                mock.patch.dict(os.environ, variables):
            if not entorno:
                os.environ.pop("DELGROWFLOW_URL", None), os.environ.pop("SAT_API_KEY", None)
            salio, veces, salida = self.correr(rfc=[RFC, "--enviar", *extra], leer=leer, padron=None)
        return salio, veces, enviado, salida

    def test_enviar_manda_la_lectura_o_el_motivo_y_nada_sensible(self):
        ruta = "/sat/buzon/repse/7/resultado"
        salio, _, enviado, salida = self.enviar()
        self.assertEqual((salio, enviado), (0, [(ruta, {"rfc": RFC, "inicio": "2027-07-01", "fin": "2027-09-30", "folio": "12345",
                                                             "fechaVencimiento": "2027-10-10"})]))
        self.assertIn("Guardado en Delgrow Flow", salida)
        for falla, motivo in ((leer_repse.Detenido("x", "rechazada"), "rechazada"), (RuntimeError(CONTRASENA), "portal")):
            salio, _, enviado, _ = self.enviar(leer=falla)
            self.assertEqual((salio, enviado), (1, [(ruta, {"rfc": RFC, "error": motivo})]))
        sin_periodo = {"periodo": None, "folio": "12345", "texto": "", "bloqueadas": []}
        self.assertEqual(self.enviar(leer=lambda *_, **__: sin_periodo)[2], [(ruta, {"rfc": RFC, "error": "sin_periodo"})])
        salio, _, _, salida = self.enviar(codigo=409)
        self.assertEqual(salio, 1)
        self.assertIn("no se guardó", salida)
        self.assertIn("RESULTADO", salida)  # lo leído se ve aunque no se haya guardado
        for sin_guardar in (409, leer_repse.recoger_buzon.ErrorDeRed("sin conexión")):
            rechazo = leer_repse.Detenido("El portal no aceptó la entrada", "rechazada")
            salio, _, _, salida = self.enviar(codigo=sin_guardar, leer=rechazo)
            self.assertEqual(salio, 1)
            self.assertIn("El portal no aceptó la entrada", salida)

    def test_sin_ventana_se_respeta_con_y_sin_enviar(self):
        vistas = []

        def leer(datos, visible=True):
            vistas.append(visible)
            return {"periodo": ("2027-07-01", "2027-09-30"), "folio": "12345", "texto": "", "bloqueadas": []}

        self.correr(leer=leer)
        self.correr(rfc=[RFC, "--sin-ventana"], leer=leer)
        self.enviar(leer=leer, extra=["--sin-ventana"])
        self.assertEqual(vistas, [True, False, False])

    def test_enviar_no_entra_si_la_app_no_lo_autoriza(self):
        for caso in ({"clientes": []}, {"padron": {"resultado": "no_aparece"}}, {"entorno": False}):
            salio, veces, enviado, _ = self.enviar(**caso)
            self.assertEqual((salio, veces, enviado), (1, 0, []), caso)
        for respuesta in (401, 404):
            salio, veces, _, salida = self.enviar(clientes=respuesta)
            self.assertEqual((salio, veces), (1, 0))
            self.assertIn(f"respondió {respuesta}", salida)

    def test_una_falla_inesperada_solo_dice_su_tipo(self):
        codigo, _, salida = self.correr(leer=RuntimeError(CONTRASENA))
        self.assertEqual(codigo, 1)
        self.assertIn("RuntimeError", salida)

    def test_periodo_calculado_como_en_la_app(self):
        self.assertEqual(leer_repse.periodo_calculado("2027-10-10"), ("2027-07-01", "2027-09-30"))
        self.assertEqual(leer_repse.periodo_calculado("2028-02-15"), ("2027-11-01", "2028-01-31"))
        self.assertEqual(leer_repse.periodo_calculado("2028-03-31"), ("2027-12-01", "2028-02-29"))
        self.assertIsNone(leer_repse.periodo_calculado(None))


if __name__ == "__main__":
    os.environ.pop("SAT_API_KEY", None)
    unittest.main()
