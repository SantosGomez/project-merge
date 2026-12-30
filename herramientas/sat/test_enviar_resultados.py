# -*- coding: utf-8 -*-
"""
Pruebas de enviar_resultados.py (rebanada 195). Solo biblioteca estándar; no se conecta a ningún servidor.

Correr desde esta carpeta:
  motor\\.venv\\Scripts\\python.exe -m unittest test_enviar_resultados -v
"""

import io
import json
import tempfile
import unittest
import urllib.error
from datetime import date
from pathlib import Path
from unittest import mock

import enviar_resultados as enviar

CSV = (
    "fecha,rfc,nombre,opinion,folio_32d,estatus,regimenes,codigo_postal,csf_ok,opinion_ok,alertas\n"
    "10/12/2026 07:00,ZZT010101AA1,A,POSITIVO,F1,ACTIVO,,88000,Sí,Sí,\n"
    "11/12/2026 07:00,ZZT010101AA1,A,INSCRITO SIN OBLIGACIONES,F2,ACTIVO,,88000,No,Sí,\n"
    "11/12/2026 07:00,ZZT020202BB2,B,NEGATIVO,F3,ACTIVO,,88000,Sí,Sí,\n"
)


class PruebasEstado(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="zz_test_sat_")
        self.addCleanup(self.tmp.cleanup)
        self.salida = Path(self.tmp.name)
        (self.salida / "Resúmenes").mkdir()
        (self.salida / "Resúmenes" / "Historial de revisiones.csv").write_text(CSV, encoding="utf-8-sig")

    def revisiones(self, estado=None):
        if estado is not None:
            ruta = self.salida / "_Sistema" / "Estado" / "ultimo_estado.json"
            ruta.parent.mkdir(parents=True, exist_ok=True)
            ruta.write_text(estado, encoding="utf-8")
        filas = enviar.leer_historial(self.salida, date(2026, 12, 1))
        leido = enviar.leer_estado(self.salida)
        return [enviar.a_revision(m, f, leido) for m, f in filas]

    def test_vencimiento_y_errores_solo_en_la_revision_que_corresponde(self):
        estado = {
            "ZZT010101AA1": {"ultima_revision": "11/12/2026 07:00", "efirma_vence": "20/01/2027", "errores": ["Constancia: falló"]},
            "ZZT020202BB2": {"ultima_revision": "09/12/2026 07:00", "efirma_vence": "20/01/2027", "errores": ["viejo"]},
        }
        vieja, a, b = self.revisiones(json.dumps(estado))
        self.assertEqual((vieja["efirma_vence"], vieja["errores"]), (None, []))
        self.assertEqual((a["efirma_vence"], a["errores"]), ("2027-01-20", ["Constancia: falló"]))
        self.assertEqual((b["efirma_vence"], b["errores"]), (None, []))

    def test_el_sentido_va_aparte_para_que_un_servidor_anterior_no_rechace_el_lote(self):
        _, a, b = self.revisiones()
        self.assertEqual((a["opinion"], a["sentido_32d"]), ("", "INSCRITO SIN OBLIGACIONES"))
        self.assertEqual((b["opinion"], b["sentido_32d"]), ("negativo", "NEGATIVO"))

    def test_un_estado_danado_o_con_fecha_rara_no_detiene_el_envio(self):
        raro = json.dumps({"ZZT010101AA1": {"ultima_revision": "11/12/2026 07:00", "efirma_vence": "31/02/2027", "errores": None}})
        for estado in (None, "{roto", "[]", raro):
            with self.subTest(estado=estado):
                self.assertTrue(all(r["efirma_vence"] is None and r["errores"] == [] for r in self.revisiones(estado)))


def rechazo(codigo, espera=None):
    cabeceras = {"Retry-After": espera} if espera else {}
    return urllib.error.HTTPError("http://prueba", codigo, "", cabeceras, io.BytesIO(b"detalle"))


class PruebasLimite(unittest.TestCase):
    """El servidor acepta 60 escrituras por minuto; con 30 clientes o más el envío las rebasa."""

    def llamar(self, respuestas):
        with mock.patch.object(enviar.urllib.request, "urlopen", side_effect=respuestas) as abrir, \
                mock.patch.object(enviar.time, "sleep") as dormir, mock.patch("builtins.print"):
            try:
                resultado = enviar.llamar("http://prueba", "clave", "PUT", b"x", "application/pdf")
            except SystemExit as e:
                resultado = e
        return resultado, abrir.call_count, [c.args[0] for c in dormir.call_args_list]

    def test_espera_lo_que_pide_el_servidor_y_continua(self):
        resultado, intentos, esperas = self.llamar([rechazo(429, "12"), io.BytesIO(b'{"ok": true}')])
        self.assertEqual((resultado, intentos, esperas), ({"ok": True}, 2, [13]))

    def test_sin_indicacion_valida_espera_un_minuto(self):
        for valor in (None, "pronto", "99999"):
            with self.subTest(valor=valor):
                _, _, esperas = self.llamar([rechazo(429, valor), io.BytesIO(b"{}")])
                self.assertEqual(esperas, [61])

    def test_no_reintenta_sin_fin_ni_otros_errores(self):
        resultado, intentos, _ = self.llamar([rechazo(429, "1") for _ in range(20)])
        self.assertIn("429", str(resultado))
        self.assertEqual(intentos, enviar.MAX_ESPERAS + 1)
        resultado, intentos, esperas = self.llamar([rechazo(401)])
        self.assertIn("401", str(resultado))
        self.assertEqual((intentos, esperas), (1, []))


if __name__ == "__main__":
    unittest.main()
