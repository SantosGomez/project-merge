# -*- coding: utf-8 -*-
"""
Pruebas de recoger_accesos.py (rebanada 201). Solo biblioteca estándar más lo que ya trae el .venv del motor, y `node`
para cifrar con el código real del navegador.

Correr desde esta carpeta, con el Python del motor:
  motor\\.venv\\Scripts\\python.exe -m unittest test_recoger_accesos -v

El servidor va simulado y se usan servicios propios del Administrador de credenciales, que se borran al terminar.
Nunca se habla con producción ni se toca el motor real.
"""

import base64
import io
import json
import os
import subprocess
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

from cryptography.hazmat.primitives.asymmetric import rsa

import recoger_accesos
import recoger_buzon
import test_recoger_buzon

AQUI = Path(__file__).resolve().parent
CIFRADOR = (AQUI.parent.parent / "Seguimiento-proyectos" / "src" / "modulos" / "sat" / "logica" / "cifrarEfirma.js").as_uri()
SERVICIO_LLAVE = "DelGrowFlow-buzon-pruebas-201"
SERVICIO_ACCESOS = "DelGrowFlow-accesos-pruebas"
RFC = "ZZTX010101AA1"
CONTRASENA = "zz_test_CENTINELA_contraseña_201"
CORREO = "zz_test_portal@ejemplo.com"
ENTORNO = {"DELGROWFLOW_URL": "http://zz-test", "SAT_API_KEY": "zz_test_clave"}

# Lee {llavePublicaPem, texto} de stdin y lo cifra con la misma función que usa el navegador.
CIFRAR_EN_NODE = """
const { cifrarPaquete } = await import(process.argv[1])
let entrada = ''
for await (const parte of process.stdin) entrada += parte
process.stdout.write(JSON.stringify(await cifrarPaquete(JSON.parse(entrada))))
"""


def cifrar_en_el_navegador(privada, datos):
    entrada = json.dumps({"llavePublicaPem": recoger_buzon.pem_publica(privada), "texto": json.dumps(datos)})
    r = subprocess.run(["node", "--input-type=module", "-e", CIFRAR_EN_NODE, CIFRADOR], input=entrada,
                       capture_output=True, text=True, encoding="utf-8", check=True, timeout=60)
    return json.loads(r.stdout)


class RecogerAccesosTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.privada = rsa.generate_private_key(public_exponent=65537, key_size=3072)
        cls.cer, cls.key = test_recoger_buzon.generar_efirma(RFC, CONTRASENA)

    def setUp(self):
        recoger_buzon.guardar_llave(SERVICIO_LLAVE, self.privada)
        self.addCleanup(recoger_buzon.borrar_llave, SERVICIO_LLAVE)
        for i in (1, 2):
            self.addCleanup(recoger_accesos.borrar_copia, SERVICIO_ACCESOS, i)
        self.reportes = []
        self.salida = ""

    def fila(self, i=1, portal="infonavit", paquete=None, **cambios):
        lleva_efirma = portal in ("idse", "repse")
        identificador = RFC if lleva_efirma else "A1234567890"
        datos = {"portal": portal, "identificador": identificador, "contrasena": CONTRASENA}
        if lleva_efirma:
            datos["key_b64"] = base64.b64encode(self.key).decode()
        else:
            datos["correo"] = CORREO
        datos.update(paquete or {})
        fila = {"id": i, "version": 3, "estado": "pendiente", "portal": portal, "identificador": identificador,
                "correo": None if lleva_efirma else CORREO, "cer": base64.b64encode(self.cer).decode() if lleva_efirma else None,
                **cifrar_en_el_navegador(self.privada, datos)}
        fila.update(cambios)
        return fila

    def correr(self, filas, codigo=200, argumentos=()):
        def llamar(base, clave, metodo, ruta, cuerpo=None):
            if metodo == "GET":
                self.assertEqual(ruta, "/sat/buzon/accesos")
                return codigo, filas
            self.reportes.append((ruta, cuerpo))
            return 200, {}

        salida = io.StringIO()
        with mock.patch.dict(os.environ, ENTORNO), redirect_stdout(salida), \
                mock.patch.object(recoger_buzon, "llamar", side_effect=llamar):
            r = recoger_accesos.main(["--servicio-llaves", SERVICIO_LLAVE, "--servicio-accesos", SERVICIO_ACCESOS,
                                      *argumentos])
        self.salida = salida.getvalue()
        for secreto in (CONTRASENA, "CENTINELA", CORREO, base64.b64encode(self.key).decode()[:40]):
            self.assertNotIn(secreto, self.salida + json.dumps(self.reportes))
        return r

    def test_abre_lo_cifrado_por_el_navegador_y_lo_guarda_en_partes(self):
        self.assertEqual(self.correr([self.fila(), self.fila(2, "idse")]), 0)
        self.assertEqual([(ruta, c["version"], c["ok"], c["reintentar"]) for ruta, c in self.reportes], [
            ("/sat/buzon/accesos/1/resultado", 3, True, False),
            ("/sat/buzon/accesos/2/resultado", 3, True, False),
        ])
        infonavit = recoger_accesos.leer_copia(SERVICIO_ACCESOS, 1)
        self.assertEqual((infonavit["identificador"], infonavit["correo"], infonavit["contrasena"]),
                         ("A1234567890", CORREO, CONTRASENA))
        idse = recoger_accesos.leer_copia(SERVICIO_ACCESOS, 2)
        self.assertEqual(base64.b64decode(idse["key_b64"]), self.key)
        self.assertEqual(base64.b64decode(idse["cer_b64"]), self.cer)

    def test_la_efirma_del_repse_se_valida_y_guarda_como_la_del_idse(self):
        self.correr([self.fila(1, "repse")])
        self.assertTrue(self.reportes[0][1]["ok"])
        copia = recoger_accesos.leer_copia(SERVICIO_ACCESOS, 1)
        self.assertEqual((copia["portal"], base64.b64decode(copia["cer_b64"])), ("repse", self.cer))
        for paquete in ({"contrasena": "zz_test_otra"}, {"key_b64": ""}):
            self.reportes = []
            self.correr([self.fila(1, "repse", paquete=paquete)])
            self.assertFalse(self.reportes[0][1]["ok"], paquete)

    def test_un_paquete_que_no_coincide_con_la_fila_no_se_guarda(self):
        casos = [{"portal": "idse"}, {"identificador": "B1234567890"}, {"correo": "zz_test_otro@ejemplo.com"},
                 {"contrasena": ""}]
        for paquete in casos:
            self.reportes = []
            self.correr([self.fila(paquete=paquete)])
            cuerpo = self.reportes[0][1]
            self.assertEqual((cuerpo["ok"], cuerpo["reintentar"]), (False, False), paquete)
            self.assertIsNone(recoger_accesos.leer_copia(SERVICIO_ACCESOS, 1), paquete)

    def test_idse_con_contrasena_equivocada_u_otro_rfc_no_se_guarda(self):
        self.correr([self.fila(1, "idse", paquete={"contrasena": "zz_test_otra"})])
        self.assertEqual(self.reportes[0][1]["mensaje"], "La contraseña no corresponde a la llave privada (.key)")
        otro, _ = test_recoger_buzon.generar_efirma("ZZTY010101AA2", CONTRASENA)
        self.reportes = []
        self.correr([self.fila(1, "idse", cer=base64.b64encode(otro).decode())])
        self.assertFalse(self.reportes[0][1]["ok"])
        self.assertIsNone(recoger_accesos.leer_copia(SERVICIO_ACCESOS, 1))

    def test_borrar_quita_la_copia_aunque_ya_no_este(self):
        self.correr([self.fila()])
        orden = {"id": 1, "version": 4, "estado": "borrar", "portal": "infonavit", "identificador": "A1234567890"}
        for _ in range(2):
            self.reportes = []
            self.assertEqual(self.correr([orden]), 0)
            self.assertEqual(self.reportes[0][1]["ok"], True)
            self.assertIsNone(recoger_accesos.leer_copia(SERVICIO_ACCESOS, 1))

    def test_una_falla_del_equipo_pide_reintentar_sin_citar_la_excepcion(self):
        with mock.patch.object(recoger_accesos, "guardar_copia", side_effect=OSError(CONTRASENA)):
            self.correr([self.fila()])
        cuerpo = self.reportes[0][1]
        self.assertEqual((cuerpo["ok"], cuerpo["reintentar"], cuerpo["mensaje"]), (False, True, recoger_accesos.MENSAJE_GENERICO))

    def test_si_el_equipo_falla_a_medias_no_queda_nada_sin_poder_borrar(self):
        real, escritas = recoger_accesos.keyring.set_password, []

        def falla_a_medias(servicio, usuario, valor):
            if len(escritas) == 3:
                raise OSError("lleno")
            real(servicio, usuario, valor)
            escritas.append(usuario)

        with mock.patch.object(recoger_accesos.keyring, "set_password", side_effect=falla_a_medias):
            self.correr([self.fila(1, "idse")])
        self.assertTrue(self.reportes[0][1]["reintentar"])
        self.assertIsNone(recoger_accesos.leer_copia(SERVICIO_ACCESOS, 1))
        recoger_accesos.borrar_copia(SERVICIO_ACCESOS, 1)
        self.assertEqual([u for u in escritas if recoger_accesos.keyring.get_password(SERVICIO_ACCESOS, u)], [])

    def test_sin_llave_del_buzon_avisa_y_no_crea_ninguna(self):
        recoger_buzon.borrar_llave(SERVICIO_LLAVE)
        self.assertEqual(self.correr([]), 1)
        self.assertIn("llave", self.salida)
        self.assertIsNone(recoger_buzon.cargar_llave(SERVICIO_LLAVE))

    def test_un_servidor_sin_esta_version_no_es_error(self):
        self.assertEqual(self.correr(None, codigo=404), 0)
        self.assertEqual(self.reportes, [])


if __name__ == "__main__":
    unittest.main()
