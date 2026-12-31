# -*- coding: utf-8 -*-
"""
Pruebas de repse_diario.py (rebanada 202c): servidor, portal y credenciales de mentira. No abre el navegador ni toca las
e.firmas registradas ni la carpeta del Monitoreo SAT.

  motor\\.venv\\Scripts\\python.exe -B -m unittest test_repse_diario -v
"""

import base64
import io
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import date
from pathlib import Path
from unittest import mock

import leer_repse
import repse_diario
import test_recoger_buzon
from leer_repse import Detenido

CONTRASENA = "zz_test_CENTINELA_ñ_202c"
RFCS = ["ZZTX010101AA1", "ZZTX010101AA2", "ZZTX010101AA3"]
LEIDO = {"periodo": ("2027-07-01", "2027-09-30"), "folio": "12345", "texto": "", "bloqueadas": []}
OK = {"inicio": "2027-07-01", "fin": "2027-09-30", "folio": "12345", "fechaVencimiento": "2027-10-10"}
EFIRMAS = {rfc: test_recoger_buzon.generar_efirma(rfc, CONTRASENA) for rfc in RFCS}


class CorridaTest(unittest.TestCase):
    def setUp(self):
        carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(carpeta.cleanup)
        self.carpeta = Path(carpeta.name)
        self.comun, _ = leer_repse.recoger_buzon.modulos_del_motor()
        self.enviados, self.entradas = [], []
        self.padron = {}  # por RFC; si no está, vigente
        self.portal = {}  # por RFC: excepción o lectura
        self.del_sat = {rfc: self.datos(rfc) for rfc in RFCS}
        self.copias = {}
        self.clientes = [{"clienteId": i, "rfc": rfc, "accesoId": None} for i, rfc in enumerate(RFCS, 1)]
        self.codigo_resultado = 200
        self.pedida, self.avisos = {"id": "zz", "estado": "en_curso"}, []

    @staticmethod
    def datos(rfc, efirma=None):
        cer, key = efirma or EFIRMAS[rfc]
        return {"rfc": rfc, "nombre": "ZZ TEST", "cer": cer, "key": key, "contrasena": CONTRASENA}

    def llamar(self, base, clave, metodo, ruta, cuerpo=None):
        if ruta == "/sat/buzon/repse":
            return (200, self.clientes) if isinstance(self.clientes, list) else (self.clientes, None)
        if ruta == "/sat/buzon/descargas":
            return 200, {"repse": self.pedida, "imss": None}
        if ruta == "/sat/buzon/descargas/repse/resultado":
            self.avisos.append((cuerpo["id"], cuerpo["estado"], cuerpo["mensaje"]))
            return 200, None
        cliente, accion = ruta.split("/")[-2:]
        rfc = RFCS[int(cliente) - 1]
        if accion == "padron":
            r = self.padron.get(rfc, {"resultado": "vigente", "folio": "12345", "fechaVencimiento": "2027-10-10"})
            if isinstance(r, Exception):
                raise r
            return 200, r
        self.assertEqual(cuerpo.pop("rfc"), rfc)
        self.enviados.append((rfc, cuerpo))
        if isinstance(self.codigo_resultado, Exception):
            raise self.codigo_resultado
        return self.codigo_resultado, None

    def cargar(self, rfc):
        if rfc not in self.del_sat:
            raise Detenido("no hay")
        if isinstance(self.del_sat[rfc], Exception):
            raise self.del_sat[rfc]
        return self.del_sat[rfc]

    def entrar(self, datos, visible=True):
        self.entradas.append(datos["rfc"])
        self.visible = visible
        r = self.portal.get(datos["rfc"], LEIDO)
        if isinstance(r, BaseException):
            raise r
        return r

    def correr(self, *argumentos, accesos=0, dia=0):
        self.enviados.clear(), self.entradas.clear()
        salida = io.StringIO()
        variables = {"DELGROWFLOW_URL": "http://localhost:1", "SAT_API_KEY": "zz_test_clave",
                     "DELGROWSAT_SALIDA": str(self.carpeta / "salida")}
        with mock.patch.dict(os.environ, variables), \
                mock.patch.object(self.comun, "datos_locales", return_value=self.carpeta), \
                mock.patch.object(leer_repse.recoger_buzon, "llamar", side_effect=self.llamar), \
                mock.patch.object(leer_repse, "cargar_efirma", side_effect=self.cargar), \
                mock.patch.object(leer_repse, "leer_portal", side_effect=self.entrar), \
                mock.patch.object(repse_diario.recoger_accesos, "main", return_value=accesos), \
                mock.patch.object(repse_diario.recoger_accesos, "leer_copia", side_effect=lambda _, i: self.copias.get(i)), \
                mock.patch.object(repse_diario, "dia_de_hoy", return_value=dia), \
                mock.patch.object(repse_diario.time, "sleep") as self.pausas, redirect_stdout(salida):
            codigo = repse_diario.main(list(argumentos))
        bitacora = "".join(f.read_text(encoding="utf-8") for f in (self.carpeta / "salida").rglob("repse_*.log"))
        for texto in (salida.getvalue(), bitacora):
            self.assertNotIn(CONTRASENA, texto)
        self.bitacora = bitacora
        return codigo

    def test_lee_a_todos_sin_ventana_con_pausa_y_lo_anota(self):
        self.assertEqual(self.correr(), 0)
        self.assertEqual(self.enviados, [(rfc, OK) for rfc in RFCS])
        self.assertEqual((self.visible, self.pausas.call_count), (False, 2))
        for rfc in RFCS:
            self.assertIn(f"{rfc}: periodo leído", self.bitacora)

    def test_sin_registro_vigente_o_sin_efirma_no_entra(self):
        self.padron[RFCS[0]] = {"resultado": "no_aparece"}
        del self.del_sat[RFCS[1]]
        self.assertEqual(self.correr(), 1)
        self.assertEqual(self.entradas, [RFCS[2]])
        self.assertEqual(self.enviados, [(RFCS[1], {"error": "efirma"}), (RFCS[2], OK)])

    def test_una_efirma_danada_no_detiene_a_los_demas(self):
        self.del_sat[RFCS[0]] = KeyError("cer")
        self.clientes[0]["accesoId"] = 5
        with mock.patch.object(repse_diario, "leer_copia_de_portales", side_effect=ValueError(CONTRASENA)):
            self.assertEqual((self.correr(), self.entradas), (1, RFCS[1:]))

    def test_usa_la_de_portales_solo_si_falta_la_del_sat_y_es_de_ese_cliente(self):
        cer, key = (base64.b64encode(x).decode() for x in EFIRMAS[RFCS[0]])
        buena = {"portal": "repse", "identificador": RFCS[0], "contrasena": CONTRASENA, "key_b64": key, "cer_b64": cer}
        self.clientes = [{"clienteId": 1, "rfc": RFCS[0], "accesoId": 5}]
        del self.del_sat[RFCS[0]]
        self.copias[5] = buena
        self.assertEqual((self.correr(), self.entradas), (0, [RFCS[0]]))
        ajena = {n: base64.b64encode(x).decode() for n, x in zip(("cer_b64", "key_b64"), EFIRMAS[RFCS[1]])}
        for mala in (None, {**buena, "portal": "idse"}, {**buena, "contrasena": "otra"}, {**buena, **ajena}, {"portal": "repse"},
                     {**buena, "identificador": RFCS[1]}, {**buena, "cer_b64": None}):
            self.copias[5] = mala
            self.assertEqual((self.correr(), self.entradas), (1, []), mala and mala.keys())
            self.assertEqual(self.enviados, [(RFCS[0], {"error": "efirma"})])

    def test_una_efirma_rechazada_no_vuelve_a_entrar_hasta_que_cambie(self):
        self.portal[RFCS[0]] = Detenido("no aceptó", "rechazada")
        self.assertEqual(self.correr(), 1)
        self.assertEqual(self.entradas, RFCS)  # uno solo no detiene a los demás
        self.correr()
        self.assertEqual(self.entradas, RFCS[1:])
        self.assertNotIn(RFCS[0], [rfc for rfc, _ in self.enviados])
        self.correr("--solo", RFCS[0].lower())  # a propósito
        self.assertEqual(self.entradas, [RFCS[0]])
        self.del_sat[RFCS[0]] = self.datos(RFCS[0], test_recoger_buzon.generar_efirma(RFCS[0], CONTRASENA))
        del self.portal[RFCS[0]]
        self.assertEqual((self.correr(), self.entradas), (0, RFCS))
        self.assertEqual((self.correr(), self.entradas), (0, RFCS))  # ya no queda marcada

    def test_dos_clientes_con_el_mismo_rfc_no_reviven_un_rechazo(self):
        rfc = RFCS[0]
        del self.del_sat[rfc]
        self.clientes = [{"clienteId": 1, "rfc": rfc, "accesoId": 5}, {"clienteId": 1, "rfc": rfc, "accesoId": 6}]
        for i in (5, 6):
            cer, key = (base64.b64encode(x).decode() for x in test_recoger_buzon.generar_efirma(rfc, CONTRASENA))
            self.copias[i] = {"portal": "repse", "identificador": rfc, "contrasena": CONTRASENA, "key_b64": key, "cer_b64": cer}
        self.portal[rfc] = Detenido("no aceptó", "rechazada")
        self.correr()
        self.assertEqual(self.entradas, [rfc, rfc])  # dos e.firmas distintas, una vez cada una
        self.correr()
        self.assertEqual(self.entradas, [])
        self.copias[6] = self.copias[5]
        self.correr("--solo", rfc)
        self.assertEqual(self.entradas, [rfc])  # --solo perdona una vez, no dos

    def test_una_prueba_local_puede_guardar_sus_copias_aparte(self):
        codigo = "import recoger_accesos, sys; sys.stdout.write(recoger_accesos.SERVICIO_ACCESOS)"
        for variable, esperado in (("zz_test_accesos", "zz_test_accesos"), ("", "DelGrowFlow-accesos")):
            salida = subprocess.run([sys.executable, "-B", "-c", codigo], cwd=Path(__file__).parent, text=True,
                                    capture_output=True, env={**os.environ, "BUZON_SERVICIO_ACCESOS": variable}).stdout
            self.assertEqual(salida, esperado)

    def test_solo_una_pedida_avisa_como_termino(self):
        self.correr()
        self.assertEqual(self.avisos, [])
        del self.del_sat[RFCS[0]]
        self.correr("--pedida")
        self.assertRegex(self.avisos.pop()[2], r"^2 de 3 clientes guardados\. ")
        self.clientes = 500
        self.correr("--pedida")
        self.assertEqual(self.avisos.pop()[:2], ("zz", "error"))
        self.pedida = None  # nadie la tiene en curso: no hay qué cerrar
        self.correr("--pedida")
        self.assertEqual(self.avisos, [])

    def test_tras_un_captcha_no_se_vuelve_a_entrar_ese_dia(self):
        self.portal = {RFCS[0]: Detenido("x", "captcha")}
        self.correr("--pedida")
        self.assertIn("captcha", self.avisos.pop()[2])
        for argumentos in (("--pedida",), ()):
            self.assertEqual((self.correr(*argumentos), self.entradas), (1, []))
        self.assertEqual(self.avisos.pop()[1], "error")
        self.portal = {}
        self.assertEqual((self.correr("--solo", RFCS[0]), self.entradas), (0, RFCS[:1]))
        (self.carpeta / "repse_captcha.txt").write_text("2020-01-01", encoding="utf-8")
        self.assertEqual(self.correr(), 0)

    def test_no_corren_dos_a_la_vez(self):
        with mock.patch.object(self.comun, "datos_locales", return_value=self.carpeta), repse_diario.candado():
            self.assertEqual((self.correr(), self.entradas), (1, []))
        self.assertEqual(self.correr(), 0)

    def test_si_falla_el_envio_el_rechazo_se_conserva(self):
        self.portal[RFCS[0]] = Detenido("no aceptó", "rechazada")
        self.codigo_resultado = ConnectionResetError()
        self.correr()
        self.codigo_resultado = 200
        self.correr()
        self.assertNotIn(RFCS[0], self.entradas)

    def test_si_la_corrida_se_corta_dentro_del_portal_no_insiste(self):
        self.portal[RFCS[0]] = KeyboardInterrupt()
        self.assertEqual(self.correr(), 1)
        self.correr()
        self.assertNotIn(RFCS[0], self.entradas)

    def test_sin_poder_leer_los_rechazos_no_entra(self):
        (self.carpeta / "repse_rechazos.json").write_text("{", encoding="utf-8")
        self.assertEqual((self.correr(), self.entradas), (1, []))

    def test_dos_fallas_seguidas_o_un_captcha_terminan_la_corrida(self):
        self.portal = {RFCS[0]: Detenido("x"), RFCS[1]: RuntimeError(CONTRASENA)}
        self.assertEqual((self.correr(), self.entradas), (1, RFCS[:2]))
        self.assertIn("faltaron 1 cliente(s)", self.bitacora)
        self.portal = {RFCS[0]: Detenido("x"), RFCS[2]: Detenido("x")}
        self.assertEqual((self.correr(), self.entradas), (1, RFCS))  # no seguidas
        self.assertNotIn("faltaron", self.bitacora.splitlines()[-1])
        self.portal = {RFCS[0]: Detenido("x", "captcha")}
        self.assertEqual((self.correr(), self.entradas), (1, RFCS[:1]))
        (self.carpeta / "repse_captcha.txt").unlink()  # al día siguiente
        self.portal = {}
        self.padron = {rfc: leer_repse.recoger_buzon.ErrorDeRed("sin conexión") for rfc in RFCS[:2]}
        self.assertEqual((self.correr(), self.entradas), (1, []))
        self.padron = {}
        self.portal = {RFCS[0]: Detenido("x", "rechazada"), RFCS[1]: Detenido("x", "rechazada")}
        self.assertEqual((self.correr(), self.entradas), (1, RFCS[:2]))  # quizá el portal los rechaza a todos

    def test_un_cliente_que_no_entra_no_reinicia_la_cuenta_de_fallas(self):
        self.clientes.append({"clienteId": 1, "rfc": RFCS[0], "accesoId": None})
        self.portal = {RFCS[0]: Detenido("x"), RFCS[2]: Detenido("x")}
        for sin_entrar in ("efirma", "registro"):
            if sin_entrar == "efirma":
                del self.del_sat[RFCS[1]]
            else:
                self.del_sat[RFCS[1]] = self.datos(RFCS[1])
                self.padron[RFCS[1]] = {"resultado": "sin_confirmar"}
            self.assertEqual((self.correr(), self.entradas), (1, [RFCS[0], RFCS[2]]), sin_entrar)

    def test_cada_dia_empieza_en_otro_cliente(self):
        for dia in range(4):
            self.correr(dia=dia)
            giro = dia % 3
            self.assertEqual(self.entradas, RFCS[giro:] + RFCS[:giro])

    def test_la_rotacion_pasa_por_todos_aunque_no_corra_en_fin_de_semana(self):
        habiles = [d for d in map(date.fromordinal, range(date(2027, 1, 4).toordinal(), date(2027, 3, 1).toordinal()))
                   if d.weekday() < 5]
        numeros = [repse_diario.dia_de_hoy(d) for d in habiles]
        self.assertEqual(numeros, list(range(numeros[0], numeros[0] + len(habiles))))

    def test_si_la_app_deja_de_guardar_no_sigue_mandando_efirmas(self):
        self.codigo_resultado = 409
        self.assertEqual((self.correr(), self.entradas), (1, RFCS[:2]))

    def test_no_corre_si_la_app_no_contesta_bien_o_el_rfc_no_esta(self):
        self.assertEqual((self.correr("--solo", "ZZTX010101AA9"), self.entradas), (1, []))
        self.clientes = 404
        self.assertEqual((self.correr(), self.entradas), (1, []))
        self.clientes = []
        self.assertEqual((self.correr(accesos=1), self.entradas), (0, []))


if __name__ == "__main__":
    unittest.main()
