# -*- coding: utf-8 -*-
"""
Pruebas de imss_diario.py (rebanada 204c): servidor, portal y credenciales de mentira. No abre el navegador ni toca las e.firmas
registradas ni la carpeta del Monitoreo SAT.

  motor\\.venv\\Scripts\\python.exe -B -m unittest test_imss_diario -v
"""

import io
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import date, datetime
from pathlib import Path
from unittest import mock

import imss_diario
import leer_imss
import leer_repse
from leer_repse import Detenido

RFCS = ["ZZTX010101AA1", "ZZTX010101AA2", "ZZTX010101AA3", "ZZTX010101AA4"]
LUNES, MARTES, MIERCOLES = date(2027, 1, 4), date(2027, 1, 5), date(2027, 1, 6)
CONTRASENA = "zz_test_CENTINELA_ñ_204c"


class CorridaTest(unittest.TestCase):
    def setUp(self):
        carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(carpeta.cleanup)
        self.carpeta = Path(carpeta.name)
        self.comun, _ = leer_repse.recoger_buzon.modulos_del_motor()
        self.hoy = MARTES
        self.reloj = 0
        self.entradas, self.enviadas, self.fallas, self.pausas = [], [], [], []
        self.portal = {}  # por RFC: excepción; si no está, descarga bien
        self.sin_efirma = set()
        self.cer = {}  # por RFC: el .cer registrado
        self.codigo_envio = 200
        self.al_entrar = lambda rfc: None
        self.clientes = [self.cliente(i) for i in range(3)]
        self.pedida, self.avisos = {"id": "zz", "estado": "en_curso"}, []

    @staticmethod
    def cliente(i, **cambios):
        return {"clienteId": i + 1, "rfc": RFCS[i], "ultima": None, "error": None, **cambios}

    def llamar(self, base, clave, metodo, ruta, cuerpo=None):
        if (metodo, ruta) == ("GET", "/sat/buzon/imss"):
            return 200, [dict(c) for c in self.clientes]
        if (metodo, ruta) == ("GET", "/sat/buzon/descargas"):
            return 200, {"repse": None, "imss": self.pedida}
        if ruta == "/sat/buzon/descargas/imss/resultado":
            self.avisos.append((cuerpo["id"], cuerpo["estado"], cuerpo["mensaje"]))
            return 200, None
        if metodo == "PUT":
            if not cuerpo:
                return 400, None
            self.enviadas.append((cuerpo["rfc"], cuerpo["fecha"][:10], cuerpo["sentido"]))
            if self.codigo_envio == 200:
                for c in self.clientes:
                    if c["rfc"] == cuerpo["rfc"]:
                        c.update(ultima=cuerpo["fecha"][:10], error=None)
            return self.codigo_envio, {"id": 1, "clienteId": 1}
        i = int(ruta.split("/")[-2])
        self.assertEqual(ruta, f"/sat/buzon/imss/{i}/resultado")
        self.fallas.append((cuerpo["rfc"], cuerpo["error"]))
        next(c for c in self.clientes if c["clienteId"] == i)["error"] = cuerpo["error"]
        return 200, None

    def cargar(self, rfc):
        if rfc in self.sin_efirma:
            raise Detenido("no hay")
        return {"rfc": rfc, "nombre": "ZZ TEST", "cer": self.cer.get(rfc, rfc.encode()), "key": b"k", "contrasena": CONTRASENA}

    def entrar(self, datos):
        self.entradas.append(datos["rfc"])
        self.al_entrar(datos["rfc"])
        falla = self.portal.get(datos["rfc"])
        if falla:
            raise falla
        return {"pdf": b"%PDF-zz", "sentido": "positiva", "texto_sentido": "Positiva", "vigencia": None, "trabajadores": 0, "bloqueadas": []}

    def correr(self, *args, hoy=None):
        """Una corrida. Devuelve el código y a quién entró en ella."""
        self.hoy = hoy or self.hoy
        antes, salida = len(self.entradas), io.StringIO()
        rutas = mock.Mock(bitacora=self.carpeta / "bitacora")
        ahora = mock.Mock(wraps=datetime)
        ahora.now.side_effect = lambda: datetime(self.hoy.year, self.hoy.month, self.hoy.day, 11, 0)
        with mock.patch.dict(imss_diario.os.environ, {"DELGROWFLOW_URL": "http://zz", "SAT_API_KEY": "zz_test_clave"}), \
                mock.patch.object(self.comun, "datos_locales", return_value=self.carpeta), \
                mock.patch.object(imss_diario, "carpeta_de_bitacora", return_value=rutas.bitacora), \
                mock.patch.object(imss_diario.recoger_buzon, "llamar", side_effect=self.llamar), \
                mock.patch.object(leer_repse, "cargar_efirma", side_effect=self.cargar), \
                mock.patch.object(leer_imss, "leer_opinion", side_effect=self.entrar), \
                mock.patch.object(leer_imss, "sentido_del_pdf", return_value="positiva"), \
                mock.patch.object(leer_imss, "datetime", ahora), mock.patch.object(imss_diario, "datetime", ahora), \
                mock.patch.object(imss_diario.time, "sleep", side_effect=self.pausas.append), \
                mock.patch.object(imss_diario.time, "monotonic", side_effect=lambda: self.reloj), redirect_stdout(salida):
            codigo = imss_diario.main(list(args))
        self.salida = salida.getvalue()
        self.assertNotIn(CONTRASENA, self.salida)
        return codigo, self.entradas[antes:]

    def copias(self, carpeta="imss_diario"):
        return [p.name for p in (self.carpeta / carpeta).glob("*.pdf")] if (self.carpeta / carpeta).exists() else []

    def test_descarga_a_todos_con_pausa_los_guarda_y_borra_la_copia_de_la_pc(self):
        codigo, entro = self.correr()
        self.assertEqual((codigo, sorted(entro)), (0, RFCS[:3]))
        self.assertEqual(sorted(self.enviadas), [(r, "2027-01-05", "positiva") for r in RFCS[:3]])
        self.assertEqual(self.pausas, [imss_diario.PAUSA_SEG] * 2)
        self.assertEqual((self.copias(), self.fallas), ([], []))
        bitacora = (self.carpeta / "bitacora" / "imss_202701.log").read_text(encoding="utf-8")
        self.assertIn(f"{RFCS[0]}: opinión positiva", bitacora)
        self.assertNotIn("ZZ TEST", bitacora)

    def test_una_al_dia_aunque_se_vuelva_a_correr(self):
        self.clientes[1]["ultima"] = "2027-01-05"
        self.assertNotIn(RFCS[1], self.correr()[1])
        self.assertEqual(self.correr(), (0, []))
        self.assertEqual(self.correr("--solo", RFCS[0]), (0, []))
        self.assertEqual(len(self.correr(hoy=MIERCOLES)[1]), 3)

    def test_la_que_ya_se_pidio_en_esta_pc_se_envia_sin_volver_a_entrar(self):
        a_mano = self.carpeta / "imss_pruebas"
        a_mano.mkdir()
        for dia in ("20270104", "20270105"):
            (a_mano / f"{RFCS[0]}_IMSS_{dia}_093000.pdf").write_bytes(b"%PDF-zz")
        self.assertNotIn(RFCS[0], self.correr()[1])
        self.assertIn((RFCS[0], "2027-01-05", "positiva"), self.enviadas)
        self.assertEqual(len(self.copias("imss_pruebas")), 2, "las pedidas a mano no se borran")

    def test_la_segunda_vuelta_solo_va_con_quien_fallo(self):
        self.portal[RFCS[1]] = Detenido("zz caído")
        self.clientes.append(self.cliente(3, ultima=None))
        codigo, _ = self.correr()
        self.assertEqual((codigo, self.fallas), (1, [(RFCS[1], "portal")]))
        self.clientes[0]["ultima"] = None  # no falló: aunque le falte, no entra en la segunda vuelta
        self.portal.clear()
        self.assertEqual(self.correr(), (0, [RFCS[1]]))
        self.assertEqual(self.correr(), (0, []))

    def test_si_no_se_pudo_guardar_la_segunda_vuelta_manda_la_misma(self):
        self.clientes = self.clientes[:1]
        self.codigo_envio = 413
        self.assertEqual(self.correr(), (1, [RFCS[0]]))
        self.assertEqual(len(self.copias()), 1)
        self.codigo_envio = 200
        self.assertEqual(self.correr(), (0, []))
        self.assertEqual((self.copias(), self.clientes[0]["ultima"]), ([], "2027-01-05"))

    def test_un_captcha_termina_el_dia(self):
        for r in RFCS:
            self.portal[r] = Detenido("zz captcha", "captcha")
        self.assertEqual(len(self.correr()[1]), 1)
        self.portal.clear()
        self.assertEqual(self.correr()[1], [])
        self.assertEqual(len(self.correr(hoy=MIERCOLES)[1]), 3)

    def test_dos_fallas_seguidas_terminan_la_corrida(self):
        for r in RFCS:
            self.portal[r] = Detenido("zz caído")
        self.assertEqual(len(self.correr()[1]), 2)

    def test_si_quiso_sacar_la_contrasena_no_vuelve_a_entrar_hasta_que_alguien_lo_pida(self):
        self.portal = {r: Detenido("zz fuga", "fuga") for r in RFCS}
        _, (primero,) = self.correr()
        self.assertEqual(self.fallas, [(primero, "fuga")])
        self.portal.clear()
        self.assertEqual(self.correr(hoy=MIERCOLES), (1, []))
        cliente = next(c for c in self.clientes if c["rfc"] == primero)
        cliente["ultima"] = "2027-01-06"
        self.assertEqual(self.correr("--solo", primero), (0, []))
        self.assertEqual(self.correr(), (1, []), "sin haber entrado, sigue detenido")
        cliente["ultima"] = None
        self.assertEqual(self.correr("--solo", primero), (0, [primero]))
        self.assertEqual(len(self.correr(hoy=date(2027, 1, 7))[1]), 3)

    def test_una_efirma_rechazada_no_vuelve_a_entrar_hasta_que_cambie(self):
        self.clientes = self.clientes[:1]
        self.portal[RFCS[0]] = Detenido("zz no", "rechazada")
        self.assertEqual(self.correr(), (1, [RFCS[0]]))
        self.assertEqual(self.correr(), (0, []), "la segunda vuelta tampoco insiste")
        self.assertEqual(self.correr(hoy=MIERCOLES)[1], [])
        self.portal.clear()
        self.cer[RFCS[0]] = b"otro"
        self.assertEqual(self.correr(hoy=date(2027, 1, 7)), (0, [RFCS[0]]))

    def test_si_la_corrida_se_corta_la_siguiente_del_dia_sigue_con_los_que_faltaban(self):
        self.clientes[0]["ultima"] = "2027-01-05"
        self.portal = {r: KeyboardInterrupt() for r in RFCS}
        self.assertEqual(len(self.correr()[1]), 1)
        self.portal.clear()
        codigo, entro = self.correr()
        self.assertEqual((codigo, sorted(entro)), (0, RFCS[1:3]))

    def test_buzon_sin_activar_se_prueba_los_lunes(self):
        self.clientes = [self.cliente(0, error="sin_activar")]
        self.assertEqual(self.correr(hoy=MARTES), (0, []))
        self.portal[RFCS[0]] = Detenido("zz", "sin_activar")
        self.assertEqual(self.correr(hoy=LUNES), (1, [RFCS[0]]))
        self.assertEqual(self.correr(hoy=LUNES)[1], [], "no es de los que se reintentan el mismo día")

    def test_sin_efirma_lo_avisa_y_sigue(self):
        self.sin_efirma = set(RFCS[:2])
        self.assertEqual(self.correr(), (1, [RFCS[2]]))
        self.assertEqual(sorted(self.fallas), [(RFCS[0], "efirma"), (RFCS[1], "efirma")])

    def test_quien_se_desmarca_durante_la_corrida_ya_no_entra(self):
        self.al_entrar = lambda rfc: setattr(self, "clientes", [c for c in self.clientes if c["rfc"] == rfc])
        self.assertEqual(len(self.correr()[1]), 1)

    def test_dos_clientes_con_el_mismo_rfc_entran_una_vez(self):
        self.clientes = [self.cliente(0), self.cliente(0, clienteId=2)]
        self.portal[RFCS[0]] = Detenido("zz caído")
        self.assertEqual(self.correr()[1], [RFCS[0]])
        self.assertEqual(self.correr()[1], [RFCS[0]])

    def test_un_captcha_con_solo_tambien_termina_el_dia(self):
        self.portal[RFCS[0]] = Detenido("zz captcha", "captcha")
        self.correr("--solo", RFCS[0])
        self.portal.clear()
        self.assertEqual(self.correr()[1], [])
        self.assertEqual(len(self.correr(hoy=MIERCOLES)[1]), 3)

    def test_si_no_se_supo_del_rechazo_se_vuelve_a_avisar(self):
        self.clientes = self.clientes[:1]
        self.portal[RFCS[0]] = Detenido("zz no", "rechazada")
        self.correr()
        self.correr(hoy=MIERCOLES)
        self.assertEqual(len(self.fallas), 1)
        self.clientes[0]["error"] = None
        self.correr(hoy=date(2027, 1, 7))
        self.assertEqual((len(self.entradas), len(self.fallas)), (1, 2))

    def test_tope_por_corrida_y_todos_pasan_en_dias_seguidos(self):
        with mock.patch.object(imss_diario, "TOPE", 2):
            self.clientes = [self.cliente(i) for i in range(4)]
            vistos = self.correr(hoy=MARTES)[1] + self.correr(hoy=MIERCOLES)[1]
        self.assertEqual((len(vistos), sorted(vistos)), (4, RFCS))

    def test_no_empieza_otro_cliente_si_ya_no_cabe_en_el_tiempo(self):
        def pasa(_rfc):
            self.reloj += imss_diario.LIMITE_SEG
        self.al_entrar = pasa
        self.assertEqual(len(self.correr()[1]), 1)

    def test_no_corren_dos_a_la_vez(self):
        with mock.patch.object(self.comun, "datos_locales", return_value=self.carpeta), leer_imss.candado():
            with self.assertRaises(Detenido), leer_imss.candado():
                pass
            with mock.patch.object(imss_diario, "ESPERA_CANDADO_SEG", 0):
                self.assertEqual(self.correr(), (1, []))
        self.assertEqual(len(self.correr()[1]), 3)

    def test_sin_servidor_o_con_la_lista_local_danada_no_entra(self):
        with mock.patch.object(self, "llamar", side_effect=imss_diario.recoger_buzon.ErrorDeRed("zz")):
            self.assertEqual(self.correr(), (1, []))
        (self.carpeta / "imss_diario.json").write_text("[", encoding="utf-8")
        self.assertEqual(self.correr(), (1, []))

    def test_una_pedida_va_con_los_que_faltan_hoy_y_avisa_como_termino(self):
        self.correr()
        self.assertEqual(self.avisos, [], "la diaria no avisa")
        self.clientes.append(self.cliente(3, error="sin_activar"))  # se marcó después de la diaria, y hoy no es lunes
        self.assertEqual(self.correr("--pedida"), (0, [RFCS[3]]))
        self.assertEqual(self.avisos.pop(), ("zz", "terminada", "1 de 1 cliente guardado."))
        self.correr("--pedida")
        self.assertEqual(self.avisos.pop()[1:], ("terminada", "No había clientes por descargar."))

    def test_una_pedida_con_mas_clientes_que_el_tope_dice_cuantos_quedan(self):
        with mock.patch.object(imss_diario, "TOPE", 2):
            self.correr("--pedida")
        self.assertEqual(self.avisos.pop()[2], "2 de 2 clientes guardados. Queda 1 por descargar: vuelve a pedirla.")

    def test_una_descarga_local_no_usa_ni_borra_las_copias_de_produccion(self):
        produccion = self.carpeta / "imss_diario"
        produccion.mkdir()
        (produccion / f"{RFCS[0]}_IMSS_20270105_093000.pdf").write_bytes(b"%PDF-zz")
        with mock.patch.object(imss_diario, "COPIAS", "imss_diario_local"):
            self.assertIn(RFCS[0], self.correr("--pedida")[1])
        self.assertEqual((len(self.copias()), self.copias("imss_diario_local")), (1, []))

    def test_una_pedida_no_gasta_la_corrida_del_dia(self):
        self.portal[RFCS[0]] = Detenido("caído", "sin_activar")
        self.correr("--pedida")
        self.assertRegex(self.avisos.pop()[2], r"^2 de 3 clientes guardados\. ")
        self.clientes.append(self.cliente(3))
        self.assertIn(RFCS[3], self.correr()[1])

    def test_una_pedida_respeta_el_rechazo_y_el_captcha_del_dia(self):
        self.clientes = self.clientes[:1]
        self.portal[RFCS[0]] = Detenido("no", "rechazada")
        self.correr("--pedida")
        self.assertEqual(self.correr("--pedida")[1], [])
        self.portal[RFCS[1]] = Detenido("captcha", "captcha")
        self.clientes = [self.cliente(1)]
        self.correr("--pedida")
        self.assertEqual(self.correr("--pedida"), (1, []))
        self.assertEqual(self.avisos[-1][1], "error")
        self.assertIn("captcha", self.avisos[-1][2])

    def test_solo_con_un_rfc_sin_marcar_no_entra(self):
        self.assertEqual(self.correr("--solo", RFCS[3]), (1, []))


if __name__ == "__main__":
    unittest.main()
