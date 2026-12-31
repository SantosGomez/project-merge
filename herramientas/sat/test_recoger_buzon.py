# -*- coding: utf-8 -*-
"""
Pruebas de recoger_buzon.py (rebanada 133c). Solo biblioteca estándar más lo que ya trae el .venv del motor.

Correr desde esta carpeta, con el Python del motor y el directorio de trabajo en cualquier lugar:
  motor\\.venv\\Scripts\\python.exe -m unittest test_recoger_buzon -v

Las pruebas de flujo levantan el backend LOCAL en un puerto libre (con la base de pruebas, con cuentas
zz_test_ y una clave de pruebas), usan un registrador FALSO (nunca el motor real: eso agregaría un cliente a las
tareas de producción) y un servicio propio del Administrador de credenciales que se borra al terminar.
Nunca se habla con producción.
"""

import base64
import datetime
import json
import os
import shutil
import subprocess
import sys
import tempfile
import http.client
import io
import unittest
import urllib.error
import urllib.request
from contextlib import redirect_stdout
from unittest import mock
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.x509.oid import NameOID

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import recoger_buzon  # noqa: E402

# Aparte de los clientes reales de esta PC: el buzón escribe junto a ellos a quién no descargarle.
CARPETA_CLIENTES = Path(tempfile.mkdtemp(prefix="zz_test_clientes_"))
os.environ["DELGROWSAT_CLIENTES"] = str(CARPETA_CLIENTES / "clientes.json")
SIN_DESCARGA = CARPETA_CLIENTES / "sin_descarga.json"


def tearDownModule():
    shutil.rmtree(CARPETA_CLIENTES, ignore_errors=True)


BACKEND = AQUI.parent.parent / "Backend"
SERVICIO_PRUEBA = "DelGrowFlow-buzon-pruebas"
CLAVE_PRUEBA = "zz_test_clave_buzon_python_0123456789"
RFC_PRUEBA = "ZZT030303AA1"
CONTRASENA = "contraseña-ZZ-123"
OID_UNICO = x509.ObjectIdentifier("2.5.4.45")


def generar_efirma(rfc=RFC_PRUEBA, contrasena=CONTRASENA):
    """Una e.firma de PRUEBA (RFC ZZT…): .cer DER con el OID 2.5.4.45 y .key PKCS#8 cifrada con contraseña."""
    llave = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    nombre = x509.Name([
        x509.NameAttribute(NameOID.COMMON_NAME, f"ZZ TEST {rfc}"),
        x509.NameAttribute(OID_UNICO, f"{rfc} / ZZTX030303HDFAAA00"),
    ])
    ahora = datetime.datetime.now(datetime.timezone.utc)
    cer = (
        x509.CertificateBuilder()
        .subject_name(nombre).issuer_name(nombre).public_key(llave.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(ahora - datetime.timedelta(days=1))
        .not_valid_after(ahora + datetime.timedelta(days=365 * 5))
        .sign(llave, hashes.SHA256())
    )
    key = llave.private_bytes(
        serialization.Encoding.DER, serialization.PrivateFormat.PKCS8,
        serialization.BestAvailableEncryption(contrasena.encode("utf-8")),
    )
    return cer.public_bytes(serialization.Encoding.DER), key


def cifrar_como_webcrypto(publica_pem, texto):
    """Arma el paquete como lo hace el navegador: AES-256-GCM (etiqueta al final) y llave AES con RSA-OAEP SHA-256."""
    publica = serialization.load_pem_public_key(publica_pem.encode("ascii"))
    llave_aes, iv = os.urandom(32), os.urandom(12)
    paquete = AESGCM(llave_aes).encrypt(iv, texto.encode("utf-8"), None)
    llave_cifrada = publica.encrypt(
        llave_aes, padding.OAEP(mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None)
    )
    return llave_cifrada, iv, paquete


class PruebaConLlaveEnKeyring(unittest.TestCase):
    def tearDown(self):
        recoger_buzon.borrar_llave(SERVICIO_PRUEBA)


class DescifradoTest(PruebaConLlaveEnKeyring):
    def test_abre_un_paquete_armado_como_webcrypto(self):
        privada = rsa.generate_private_key(public_exponent=65537, key_size=3072)
        texto = json.dumps({"key_b64": "S0VZ", "contrasena": CONTRASENA})
        llave, iv, paquete = cifrar_como_webcrypto(recoger_buzon.pem_publica(privada), texto)
        self.assertEqual(len(llave), 384)
        datos = recoger_buzon.descifrar_paquete(privada, llave, iv, paquete)
        self.assertEqual(datos, {"key_b64": "S0VZ", "contrasena": CONTRASENA})

    def test_llave_rotada_o_paquete_alterado_no_se_abre(self):
        vieja = rsa.generate_private_key(public_exponent=65537, key_size=3072)
        nueva = rsa.generate_private_key(public_exponent=65537, key_size=3072)
        llave, iv, paquete = cifrar_como_webcrypto(
            recoger_buzon.pem_publica(vieja), json.dumps({"key_b64": "S0VZ", "contrasena": "x"})
        )
        with self.assertRaises(ValueError) as c:
            recoger_buzon.descifrar_paquete(nueva, llave, iv, paquete)
        self.assertEqual(str(c.exception), "No se pudo abrir el paquete; vuelve a subir la e.firma")
        alterado = bytes([paquete[0] ^ 1]) + paquete[1:]
        with self.assertRaises(ValueError):
            recoger_buzon.descifrar_paquete(vieja, llave, iv, alterado)

    def test_un_paquete_sin_contrasena_no_se_acepta(self):
        privada = rsa.generate_private_key(public_exponent=65537, key_size=3072)
        llave, iv, paquete = cifrar_como_webcrypto(recoger_buzon.pem_publica(privada), json.dumps({"key_b64": "S0VZ"}))
        with self.assertRaises(ValueError):
            recoger_buzon.descifrar_paquete(privada, llave, iv, paquete)

    def test_la_llave_privada_de_3072_bits_cabe_en_el_administrador_de_credenciales(self):
        privada = rsa.generate_private_key(public_exponent=65537, key_size=3072)
        self.assertIsNone(recoger_buzon.cargar_llave(SERVICIO_PRUEBA))
        recoger_buzon.guardar_llave(SERVICIO_PRUEBA, privada)
        leida = recoger_buzon.cargar_llave(SERVICIO_PRUEBA)
        self.assertEqual(leida.private_numbers(), privada.private_numbers())
        recoger_buzon.borrar_llave(SERVICIO_PRUEBA)
        self.assertIsNone(recoger_buzon.cargar_llave(SERVICIO_PRUEBA))


class TraduccionTest(unittest.TestCase):
    def test_errores_del_motor_se_traducen_y_lo_desconocido_no_se_filtra(self):
        t = recoger_buzon.traducir_error
        self.assertEqual(
            t("No se pudo abrir la clave privada (.key): la contraseña es incorrecta o el archivo no es la clave privada de la e.firma."),
            "La contraseña no corresponde a la llave privada (.key)",
        )
        self.assertIn("no es la de ese certificado", t("La clave privada (.key) no corresponde al certificado (.cer)."))
        self.assertEqual(t("Traceback secreto contrasena=abc"), recoger_buzon.MENSAJE_GENERICO)
        self.assertEqual(t(None), recoger_buzon.MENSAJE_GENERICO)


class MotorAceptaLaEfirmaDePruebaTest(unittest.TestCase):
    """Solo lectura: valida la e.firma de prueba con el módulo del motor, sin registrar nada."""

    def test_efirma_de_prueba_es_aceptada_por_validar_llave(self):
        sys.path.insert(0, str(AQUI / "motor" / "app"))
        try:
            import efirma
        except ImportError:
            self.skipTest("no está el módulo efirma del motor")
        cer, key = generar_efirma()
        info = efirma.leer_certificado(cer)
        self.assertEqual(info["rfc"], RFC_PRUEBA)
        self.assertTrue(info["es_fiel"])
        self.assertTrue(info["vigente"])
        efirma.validar_llave(key, CONTRASENA, info)
        with self.assertRaises(efirma.ErrorEfirma):
            efirma.validar_llave(key, "otra contraseña", info)


class LectorToleranteTest(unittest.TestCase):
    """Certificados que el SAT emite fuera del estándar (la «Ñ» en T61String latin-1) y que OpenSSL sí lee."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, str(AQUI / "motor" / "app"))
        import efirma
        cls.efirma = efirma
        cls.cer, cls.key = generar_efirma()
        cls.normal = cls.efirma.leer_certificado(cls.cer)

    def con_nombre(self, etiqueta, nombre):
        """Cambia el tipo y los bytes del CN (emisor y titular) sin cambiar su longitud."""
        original = f"ZZ TEST {RFC_PRUEBA}".encode("ascii")
        self.assertEqual(len(nombre), len(original))
        largo = bytes([len(original)])
        cer = self.cer.replace(b"\x0c" + largo + original, bytes([etiqueta]) + largo + nombre)
        self.assertNotEqual(cer, self.cer)
        return cer

    def comprobar(self, cer, nombre):
        info = self.efirma.leer_certificado(cer)
        self.assertEqual(info["nombre"], nombre)
        for dato in ("rfc", "no_certificado", "vigencia_inicio", "vigencia_fin", "es_fiel", "vigente"):
            self.assertEqual(info[dato], self.normal[dato], dato)
        self.efirma.validar_llave(self.key, CONTRASENA, info)

    def test_lee_el_nombre_con_enie_en_formato_antiguo(self):
        for etiqueta in (0x14, 0x0C, 0x13):  # T61String, UTF8String y PrintableString
            self.comprobar(self.con_nombre(etiqueta, "ZZ PEÑA GOMEZ TEST-A".encode("latin-1")), "ZZ PEÑA GOMEZ TEST-A")

    def test_lee_caracteres_que_printablestring_no_admite(self):
        self.comprobar(self.con_nombre(0x13, b"ZZ TEST & CIA_@ SA A"), "ZZ TEST & CIA_@ SA A")

    def test_ignora_los_bytes_que_sobran_al_final(self):
        self.comprobar(self.cer + b"\r\n", f"ZZ TEST {RFC_PRUEBA}")

    def test_lo_que_no_es_un_certificado_se_sigue_rechazando(self):
        for datos in (b"", b"hola", b"\x30", b"\x30\x80\x00\x00", b"\x30\x84\xff\xff\xff\xff", self.cer[:-40], self.key):
            with self.assertRaises(self.efirma.ErrorEfirma):
                self.efirma.leer_certificado(datos)

    def test_otra_llave_se_rechaza_tambien_con_un_certificado_reparado(self):
        _, otra = generar_efirma()
        info = self.efirma.leer_certificado(self.con_nombre(0x14, "ZZ PEÑA GOMEZ TEST-A".encode("latin-1")))
        with self.assertRaises(self.efirma.ErrorEfirma):
            self.efirma.validar_llave(otra, CONTRASENA, info)


class LongitudesTest(unittest.TestCase):
    def test_longitudes_incorrectas_se_rechazan_antes_de_descifrar(self):
        privada = mock.Mock()
        casos = [(b"x" * 383, b"i" * 12, b"p" * 20), (b"x" * 384, b"i" * 11, b"p" * 20), (b"x" * 384, b"i" * 12, b"p" * 16)]
        for llave, iv, paquete in casos:
            with self.assertRaises(ValueError) as c:
                recoger_buzon.descifrar_paquete(privada, llave, iv, paquete)
            self.assertEqual(str(c.exception), recoger_buzon.MENSAJE_PAQUETE)
        privada.decrypt.assert_not_called()


class RegistradorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporal = Path(tempfile.mkdtemp(prefix="zz_test_reg_"))
        cls.registrador = cls.temporal / "registrador_falso.py"
        cls.registrador.write_text(REGISTRADOR_FALSO, encoding="utf-8")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.temporal, ignore_errors=True)

    def registrar(self, modo, **entorno):
        with mock.patch.dict(os.environ, {"FALSO_MODO": modo, "FALSO_ESPERADO": "{}", **entorno}):
            return recoger_buzon.registrar_en_el_motor(str(self.registrador), "Q0VS", "S0VZ", "x", "Cliente")

    def test_salida_que_no_es_un_objeto_json_da_el_mensaje_generico(self):
        for modo in ("lista", "numero", "texto", "texto_json"):
            self.assertEqual(self.registrar(modo), (False, recoger_buzon.MENSAJE_GENERICO), modo)

    def test_el_registrador_no_recibe_la_clave_de_envio_ni_la_direccion(self):
        ok, mensaje = self.registrar("ok", SAT_API_KEY="zz_test_clave", DELGROWFLOW_URL="http://127.0.0.1:1")
        self.assertTrue(ok, mensaje)


class FallaDelSistemaTest(unittest.TestCase):
    """Una falla del equipo (no de los archivos) conserva la e.firma en el servidor y deja su motivo en la bitácora."""

    def setUp(self):
        self.temporal = Path(tempfile.mkdtemp(prefix="zz_test_falla_"))
        self.addCleanup(shutil.rmtree, self.temporal, True)
        self.registrador = self.temporal / "registrador_falso.py"
        self.registrador.write_text(REGISTRADOR_FALSO, encoding="utf-8")
        self.registro = self.temporal / "salida" / "_Sistema" / "Bitácora" / "buzon_errores.log"

    def procesar(self, modo):
        reportes = []

        def llamar(base, clave, metodo, ruta, cuerpo=None):
            reportes.append(cuerpo)
            return 200, {}

        solicitud = {"id": 7, "rfc": RFC_PRUEBA, "llave_cifrada": "", "iv": "", "paquete_cifrado": "", "cer": "Q0VS"}
        entorno = {"FALSO_MODO": modo, "FALSO_ESPERADO": "{}", "DELGROWSAT_SALIDA": str(self.temporal / "salida")}
        paquete = {"key_b64": "S0VZ", "contrasena": CONTRASENA}
        with mock.patch.dict(os.environ, entorno), mock.patch.object(recoger_buzon, "llamar", side_effect=llamar), \
                mock.patch.object(recoger_buzon, "descifrar_paquete", return_value=paquete), redirect_stdout(io.StringIO()):
            recoger_buzon.procesar("http://x", "k", object(), solicitud, str(self.registrador))
        return reportes[0]

    def test_una_falla_del_equipo_pide_reintentar(self):
        for modo in ("revienta", "certificado", "texto"):
            cuerpo = self.procesar(modo)
            self.assertEqual((cuerpo["ok"], cuerpo.get("reintentar")), (False, True), modo)
            self.assertEqual(cuerpo["mensaje"], recoger_buzon.MENSAJE_GENERICO)

    def test_un_error_de_la_persona_no_se_reintenta_ni_se_anota(self):
        cuerpo = self.procesar("contrasena")
        self.assertFalse(cuerpo.get("reintentar"))
        self.assertFalse(self.registro.exists())

    def test_el_motivo_tecnico_queda_en_la_bitacora_sin_secretos(self):
        self.procesar("revienta")
        self.procesar("certificado")
        texto = self.registro.read_text(encoding="utf-8")
        self.assertIn(f"Solicitud 7 ({RFC_PRUEBA})", texto)
        self.assertRegex(texto, r"ValueError en registrador_falso\.py:\d+")
        self.assertIn("error parsing asn1 value", texto)
        self.assertNotIn("contrase", texto)
        for secreto in (CONTRASENA, "S0VZ", "Q0VS"):
            self.assertNotIn(secreto, texto)

    def test_si_no_se_puede_anotar_el_resultado_se_reporta_igual(self):
        (self.temporal / "salida").write_text("no es una carpeta", encoding="utf-8")
        self.assertTrue(self.procesar("revienta")["reintentar"])


class RedTest(unittest.TestCase):
    def test_cortes_de_red_se_vuelven_error_de_red_sin_traza(self):
        for falla in (TimeoutError("lento"), http.client.RemoteDisconnected("cortado"), ConnectionResetError("reset")):
            with mock.patch("urllib.request.urlopen", side_effect=falla):
                with self.assertRaises(recoger_buzon.ErrorDeRed):
                    recoger_buzon.llamar("http://127.0.0.1:1", "k", "GET", "/x")

    def test_main_con_corte_de_red_sale_con_1_y_sin_traza(self):
        entorno = {"DELGROWFLOW_URL": "http://127.0.0.1:1", "SAT_API_KEY": "zz_test_clave"}
        with mock.patch.dict(os.environ, entorno), mock.patch("urllib.request.urlopen", side_effect=TimeoutError("lento")):
            with mock.patch.object(recoger_buzon, "asegurar_llave", return_value=object()):
                with redirect_stdout(io.StringIO()):
                    self.assertEqual(recoger_buzon.main(["--servicio-llaves", SERVICIO_PRUEBA]), 1)


class ReporteYLlaveTest(PruebaConLlaveEnKeyring):
    def test_no_se_guarda_la_privada_si_el_servidor_rechaza_la_publica(self):
        with mock.patch.object(recoger_buzon, "llamar", return_value=(400, {"error": "x"})):
            with self.assertRaises(recoger_buzon.ErrorDeRed):
                recoger_buzon.asegurar_llave(SERVICIO_PRUEBA, "http://x", "k", False)
        self.assertIsNone(recoger_buzon.cargar_llave(SERVICIO_PRUEBA))

    def test_aviso_si_el_servidor_responde_409_o_404_al_reportar(self):
        solicitud = {"id": 7, "rfc": RFC_PRUEBA, "llave_cifrada": "", "iv": "", "paquete_cifrado": "", "cer": ""}
        for codigo in (409, 404):
            salida = io.StringIO()
            with mock.patch.object(recoger_buzon, "llamar", return_value=(codigo, None)), redirect_stdout(salida):
                recoger_buzon.procesar("http://x", "k", object(), solicitud, "no-se-usa")
            self.assertIn(f"el servidor respondió {codigo} al reportar", salida.getvalue())

    def test_la_corrida_sigue_con_las_demas_y_procesa_a_lo_mas_el_tope(self):
        pendientes = [{"id": i} for i in range(recoger_buzon.MAX_POR_CORRIDA + 3)]
        entorno = {"DELGROWFLOW_URL": "http://x", "SAT_API_KEY": "k"}
        with mock.patch.dict(os.environ, entorno), mock.patch.object(recoger_buzon, "asegurar_llave", return_value=object()), \
                mock.patch.object(recoger_buzon, "llamar", return_value=(200, pendientes)), \
                mock.patch.object(recoger_buzon, "atender_descargas", return_value=0), \
                mock.patch.object(recoger_buzon, "anotar_sin_descarga", return_value=0), \
                mock.patch.object(recoger_buzon, "procesar", return_value=False) as proc:
            self.assertEqual(recoger_buzon.main([]), 0)
        self.assertEqual(proc.call_count, recoger_buzon.MAX_POR_CORRIDA)


TAREA_REINTENTOS = "DelGrow - Monitoreo SAT reintentos"
TAREA_DIARIA = "DelGrow - Monitoreo SAT diario"
ORDEN = {"id": "zz_test_orden'; Remove-Item x"}


class OrdenDeDescargaTest(unittest.TestCase):
    """PowerShell va simulado: nunca se consulta ni se lanza una tarea real."""

    def setUp(self):
        self.salida = Path(tempfile.mkdtemp(prefix="zz_test_salida_"))
        self.addCleanup(shutil.rmtree, self.salida, True)
        self.comandos = []
        self.reportes = []
        self.pasos = []
        self.corriendo = None
        self.falla_al_lanzar = False

    def powershell(self, argumentos, **_):
        self.assertEqual(argumentos[0], "powershell.exe")
        comando = argumentos[-1]
        self.comandos.append(comando)
        if comando.startswith("Start-ScheduledTask"):
            self.pasos.append("lanzar")
            return subprocess.CompletedProcess(argumentos, 1 if self.falla_al_lanzar else 0, "", "")
        estado = "Running" if self.corriendo and f"'{self.corriendo}'" in comando else "Ready"
        return subprocess.CompletedProcess(argumentos, 0, estado + "\r\n", "")

    def atender(self, respuesta=(200, {"orden": ORDEN}), al_reportar=(200, {})):
        def llamar(base, clave, metodo, ruta, cuerpo=None):
            if metodo == "POST":
                self.reportes.append((ruta, cuerpo))
                self.pasos.append("reportar")
                return al_reportar
            self.assertEqual(ruta, "/sat/buzon/orden")
            return respuesta

        salida = io.StringIO()
        with mock.patch.dict(os.environ, {"DELGROWSAT_SALIDA": str(self.salida)}), redirect_stdout(salida), \
                mock.patch.object(recoger_buzon, "llamar", side_effect=llamar), \
                mock.patch.object(recoger_buzon.subprocess, "run", side_effect=self.powershell):
            codigo = recoger_buzon.atender_orden("http://x", "k", None)
        return codigo, salida.getvalue()

    def lanzamientos(self):
        return [c for c in self.comandos if c.startswith("Start-ScheduledTask")]

    def test_un_servidor_sin_esta_version_responde_404_y_no_pasa_nada(self):
        self.assertEqual(self.atender((404, {"mensaje": "no"})), (0, ""))
        self.assertEqual((self.comandos, self.reportes), ([], []))

    def test_sin_orden_no_consulta_tareas(self):
        self.assertEqual(self.atender((200, {"orden": None}))[0], 0)
        self.assertEqual((self.comandos, self.reportes), ([], []))

    def test_con_orden_lanza_los_reintentos_y_reporta_ok(self):
        self.assertEqual(self.atender()[0], 0)
        self.assertEqual(self.lanzamientos(), [f"Start-ScheduledTask -TaskName '{TAREA_REINTENTOS}' -ErrorAction Stop"])
        ruta, cuerpo = self.reportes[0]
        self.assertEqual(ruta, "/sat/buzon/orden/resultado")
        self.assertEqual((cuerpo["id"], cuerpo["ok"]), (ORDEN["id"], True))
        self.assertTrue(cuerpo["mensaje"])
        self.assertEqual(self.pasos, ["reportar", "lanzar"], "se reporta antes: los resultados pueden llegar en un segundo")
        self.assertFalse(any(ORDEN["id"] in c for c in self.comandos), "nada del servidor en la línea de comandos")

    def test_con_una_tarea_del_motor_corriendo_no_lanza_ni_reporta(self):
        for tarea in (TAREA_REINTENTOS, TAREA_DIARIA):
            self.corriendo = tarea
            self.assertEqual(self.atender()[0], 0)
            self.assertEqual((self.lanzamientos(), self.reportes), ([], []), tarea)

    def test_con_el_candado_del_motor_vigente_no_lanza_ni_reporta(self):
        sys.path.insert(0, str(AQUI / "motor" / "app"))
        import rutas
        rutas.tomar_candado(rutas.Rutas(self.salida), "zz_test")
        self.assertEqual(self.atender()[0], 0)
        self.assertEqual((self.lanzamientos(), self.reportes), ([], []))

    def test_si_no_se_puede_lanzar_reporta_el_fallo(self):
        self.falla_al_lanzar = True
        self.atender()
        cuerpo = self.reportes[-1][1]
        self.assertFalse(cuerpo["ok"])
        self.assertIn("Avisa a sistemas", cuerpo["mensaje"])

    def test_si_no_hay_powershell_reporta_el_fallo(self):
        self.powershell = mock.Mock(side_effect=OSError("no está"))
        self.atender()
        self.assertFalse(self.reportes[-1][1]["ok"])

    def test_si_el_servidor_no_acepta_el_reporte_no_lanza(self):
        self.assertEqual(self.atender(al_reportar=(409, {}))[0], 0)
        self.assertEqual(self.lanzamientos(), [])

    def test_las_corridas_no_abren_ventana_que_frene_el_envio(self):
        lineas = {n: (AQUI / "motor" / n).read_text(encoding="utf-8") for n in ("ejecutar_reintento.bat", "ejecutar_diario.bat")}
        self.assertRegex(lineas["ejecutar_reintento.bat"], r"sat_diario\.py --pendientes --sin-segunda-vuelta --sin-ventana\s")
        self.assertRegex(lineas["ejecutar_diario.bat"], r"sat_diario\.py --sin-ventana\s", "a la 1:00 nadie puede cerrarla")

    def descargas(self, respuesta, al_reportar=200):
        def llamar(base, clave, metodo, ruta, cuerpo=None):
            if metodo == "GET":
                self.assertEqual(ruta, "/sat/buzon/descargas")
                return respuesta
            self.reportes.append((ruta, cuerpo["id"], cuerpo["estado"]))
            self.pasos.append("reportar")
            return al_reportar, {}

        with redirect_stdout(io.StringIO()), mock.patch.object(recoger_buzon, "llamar", side_effect=llamar), \
                mock.patch.object(recoger_buzon.subprocess, "run", side_effect=self.powershell):
            return recoger_buzon.atender_descargas("http://x", "k", None)

    def test_las_descargas_pedidas_lanzan_su_tarea_y_solo_las_pendientes(self):
        pedidas = {"repse": {"id": "'; zz_test", "estado": "pendiente"}, "imss": {"id": "b", "estado": "en_curso"}}
        self.assertEqual(self.descargas((200, pedidas)), 0)
        self.assertEqual(self.comandos, ["Start-ScheduledTask -TaskName 'DelGrow - REPSE a pedido' -ErrorAction Stop"])
        self.assertEqual(self.reportes, [("/sat/buzon/descargas/repse/resultado", "'; zz_test", "en_curso")])
        self.assertEqual(self.pasos, ["reportar", "lanzar"])

    def test_una_descarga_que_no_se_puede_lanzar_queda_en_error(self):
        self.falla_al_lanzar = True
        self.descargas((200, {"repse": None, "imss": {"id": "b", "estado": "pendiente"}}))
        self.assertEqual([r[2] for r in self.reportes], ["en_curso", "error"])

    def test_sin_descargas_o_con_un_servidor_anterior_no_lanza_nada(self):
        self.assertEqual(self.descargas((404, None)), 0)
        self.assertEqual(self.descargas((200, {"repse": None, "imss": None})), 0)
        self.assertEqual((self.comandos, self.reportes), ([], []))
        self.assertEqual(self.descargas((200, {"repse": {"id": "a", "estado": "pendiente"}}), al_reportar=409), 0)
        self.assertEqual(self.comandos, [])

    def test_main_atiende_la_orden_despues_de_las_solicitudes(self):
        llamadas = []
        entorno = {"DELGROWFLOW_URL": "http://x", "SAT_API_KEY": "k"}
        with mock.patch.dict(os.environ, entorno), mock.patch.object(recoger_buzon, "asegurar_llave", return_value=object()), \
                mock.patch.object(recoger_buzon, "llamar", return_value=(200, [{"id": 1}])), \
                mock.patch.object(recoger_buzon, "anotar_sin_descarga", return_value=0), \
                mock.patch.object(recoger_buzon, "procesar", side_effect=lambda *a: llamadas.append("solicitud")), \
                mock.patch.object(recoger_buzon, "atender_orden", side_effect=lambda *a: llamadas.append("orden") or 0), \
                mock.patch.object(recoger_buzon, "atender_descargas", side_effect=lambda *a: llamadas.append("descargas") or 0):
            self.assertEqual(recoger_buzon.main([]), 0)
        self.assertEqual(llamadas, ["solicitud", "orden", "descargas"])


LANZADOR_FALSO = r"""
import os, sys
with open(os.environ["FALSO_TAREAS"], "a", encoding="utf-8") as f:
    f.write(sys.argv[1] + "\n")
print("Ready")
"""


# Script de apoyo (JS) que levanta el backend local con la base de pruebas, crea una cuenta zz_test_ y atiende
# órdenes por stdin: «fila ID» (estado y campos en NULL), «cifrar» (con WebCrypto, como el navegador) y «reiniciar».
AYUDANTE_JS = r"""
const path = require('node:path');
const readline = require('node:readline');
const [, , BACK, CLAVE, RFC] = process.argv;
process.chdir(BACK);
process.env.SAT_API_KEY = CLAVE;
const cargar = (m) => require(path.join(BACK, m));
(async () => {
  const bd = cargar('soporte-pruebas/bd');
  const http = cargar('soporte-pruebas/http');
  const { query } = cargar('src/config/db');
  await bd.prepararBaseDeDatos();
  const previa = (await query("SELECT valor FROM sat_ajustes WHERE clave = 'llave_publica_buzon'"))[0];
  const ordenPrevia = (await query("SELECT valor FROM sat_ajustes WHERE clave = 'orden_descarga'"))[0];
  const limpiarSolicitudes = async () => {
    await query("DELETE FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'");
    await query("DELETE FROM sat_ajustes WHERE clave = 'orden_descarga'");
  };
  await limpiarSolicitudes();
  await query("UPDATE clientes SET rfc = NULL WHERE rfc LIKE 'ZZT%'");
  await query("DELETE FROM sat_ajustes WHERE clave = 'llave_publica_buzon'");
  const servidor = await http.iniciarServidor();
  const admin = await bd.crearUsuarioDePrueba('administrador');
  const token = await http.iniciarSesion(servidor.puerto, admin.correo, admin.password);
  const cliente = await bd.crearClienteDePrueba(admin.id);
  await query('UPDATE clientes SET rfc = ? WHERE id = ?', [RFC, cliente.id]);
  console.log('@@' + JSON.stringify({ puerto: servidor.puerto, token, nombre_cliente: cliente.nombre }));
  const b64 = (b) => Buffer.from(b).toString('base64');
  const entrada = readline.createInterface({ input: process.stdin });
  entrada.on('line', async (linea) => {
    const orden = JSON.parse(linea);
    let respuesta = {};
    if (orden.cmd === 'fila') {
      const f = (await query('SELECT * FROM sat_solicitudes_efirma WHERE id = ?', [orden.id]))[0];
      respuesta = { estado: f.estado, mensaje: f.mensaje, procesado: Boolean(f.procesado_en),
        nulos: ['cer', 'llave_cifrada', 'iv', 'paquete_cifrado'].every((c) => f[c] === null) };
    } else if (orden.cmd === 'cifrar') {
      const pem = (await query("SELECT valor FROM sat_ajustes WHERE clave = 'llave_publica_buzon'"))[0].valor;
      const subtle = require('node:crypto').webcrypto.subtle;
      const der = Buffer.from(pem.replace(/-----[A-Z ]+-----|\s/g, ''), 'base64');
      const publica = await subtle.importKey('spki', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
      const aes = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
      const iv = require('node:crypto').webcrypto.getRandomValues(new Uint8Array(12));
      const paquete = await subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(JSON.stringify(orden.texto)));
      const llave = await subtle.encrypt({ name: 'RSA-OAEP' }, publica, await subtle.exportKey('raw', aes));
      respuesta = { llave_cifrada: b64(llave), iv: b64(iv), paquete_cifrado: b64(paquete) };
    } else if (orden.cmd === 'reiniciar') {
      await limpiarSolicitudes();
    }
    console.log('@@' + JSON.stringify(respuesta));
  });
  entrada.on('close', async () => {
    await limpiarSolicitudes();
    await query("DELETE FROM sat_ajustes WHERE clave = 'llave_publica_buzon'");
    if (previa) await query("INSERT INTO sat_ajustes (clave, valor) VALUES ('llave_publica_buzon', ?)", [previa.valor]);
    if (ordenPrevia) await query("INSERT INTO sat_ajustes (clave, valor) VALUES ('orden_descarga', ?)", [ordenPrevia.valor]);
    await servidor.cerrar();
    await bd.limpiarDatosDePrueba();
    await bd.cerrarBaseDeDatos();
    process.exit(0);
  });
})().catch((e) => { console.error(e); process.exit(1); });
"""

REGISTRADOR_FALSO = r'''
import json, os, sys
datos = json.loads(sys.stdin.read())
esperado = json.loads(os.environ["FALSO_ESPERADO"])
modo = os.environ.get("FALSO_MODO", "ok")
distintos = [k for k, v in esperado.items() if datos.get(k) != v]
if sys.argv[1:] != ["registrar-efirma"] or distintos:
    print(json.dumps({"ok": False, "error": "El registrador falso recibió datos distintos en: " + ", ".join(distintos)}))
    sys.exit(1)
if modo == "lista":
    print(json.dumps([1, 2]))
    sys.exit(0)
if modo == "numero":
    print("42")
    sys.exit(0)
if modo == "texto":
    print("esto no es json")
    sys.exit(0)
if modo == "texto_json":
    print(json.dumps("hola"))
    sys.exit(0)
if "SAT_API_KEY" in os.environ or "DELGROWFLOW_URL" in os.environ:
    print(json.dumps({"ok": False, "error": "El registrador falso recibió SAT_API_KEY o DELGROWFLOW_URL"}))
    sys.exit(1)
if modo == "revienta":
    raise ValueError("dato secreto: " + datos["contrasena"] + "\n" + datos["contrasena"])
if modo == "certificado":
    print(json.dumps({"ok": False, "error": "El archivo .cer no es un certificado válido.", "tecnico": "error parsing asn1 value: ParseError"}))
    sys.exit(1)
if modo == "contrasena":
    print(json.dumps({"ok": False, "error": "No se pudo abrir la clave privada (.key): la contraseña es incorrecta o el archivo no es la clave privada de la e.firma."}))
    sys.exit(1)
print(json.dumps({"ok": True, "cliente": {"rfc": "ZZT030303AA1"}}))
'''


class SinDescargaTest(unittest.TestCase):
    """Rebanada 208: clientes con «¿Descargar constancia y opinión 32-D?» en «No»."""

    def setUp(self):
        self.comun, _ = recoger_buzon.modulos_del_motor()
        self.addCleanup(SIN_DESCARGA.unlink, missing_ok=True)
        self.addCleanup(self.comun.ruta_clientes().unlink, missing_ok=True)
        self.comun.guardar_clientes([
            {"rfc": "ZZT010101AA1", "metodo": "efirma"}, {"rfc": "zzt020202aa2", "metodo": "efirma"},
            {"rfc": "ZZT030303AA3", "metodo": "efirma", "activo": False}])

    def anotar(self, *respuesta):
        with mock.patch.object(recoger_buzon, "llamar", return_value=respuesta), redirect_stdout(io.StringIO()) as salida:
            return recoger_buzon.anotar_sin_descarga("http://x", "k"), salida.getvalue()

    def por_descargar(self):
        return [c["rfc"] for c in self.comun.clientes_por_descargar()]

    def test_el_motor_se_salta_a_los_marcados_y_conserva_su_efirma(self):
        self.assertEqual(self.por_descargar(), ["ZZT010101AA1", "zzt020202aa2"])
        self.assertEqual(self.anotar(200, {"rfcs": ["ZZT020202AA2"]})[0], 0)
        self.assertEqual(self.por_descargar(), ["ZZT010101AA1"])
        import leer_repse
        self.assertEqual(len(leer_repse.clientes_con_efirma()), 3)
        self.anotar(200, {"rfcs": []})
        self.assertEqual(len(self.por_descargar()), 2)

    def test_sin_respuesta_buena_se_queda_la_lista_anterior(self):
        self.anotar(200, {"rfcs": ["ZZT020202AA2"]})
        self.assertEqual(self.anotar(404, None)[0], 0, "el servidor aún no tiene esta versión")
        for respuesta in ((401, None), (200, None), (200, {"rfcs": None}), (200, {"rfcs": [1]})):
            codigo, texto = self.anotar(*respuesta)
            self.assertEqual(codigo, 1, respuesta)
            self.assertIn("El servidor respondió", texto)
        self.assertEqual(self.por_descargar(), ["ZZT010101AA1"])

    def test_un_fallo_de_red_no_corta_la_vuelta(self):
        self.anotar(200, {"rfcs": ["ZZT020202AA2"]})
        with mock.patch.object(recoger_buzon, "llamar", side_effect=recoger_buzon.ErrorDeRed("El servidor respondió 500")), \
                redirect_stdout(io.StringIO()) as salida:
            self.assertEqual(recoger_buzon.anotar_sin_descarga("http://x", "k"), 1)
        self.assertIn("se usa la lista anterior", salida.getvalue())
        self.assertEqual(self.por_descargar(), ["ZZT010101AA1"])

    def test_el_modo_corto_solo_anota_la_lista(self):
        rutas = []
        entorno = {"DELGROWFLOW_URL": "http://x", "SAT_API_KEY": "k"}
        with mock.patch.dict(os.environ, entorno), mock.patch.object(recoger_buzon, "asegurar_llave", side_effect=AssertionError), \
                mock.patch.object(recoger_buzon, "llamar", side_effect=lambda b, c, m, ruta: rutas.append(ruta) or (200, {"rfcs": ["ZZT020202AA2"]})):
            self.assertEqual(recoger_buzon.main(["--solo-sin-descarga"]), 0)
        self.assertEqual(rutas, ["/sat/buzon/sin-descarga"])
        self.assertEqual(self.por_descargar(), ["ZZT010101AA1"])

    def test_las_corridas_programadas_refrescan_la_lista_antes_de_entrar_al_sat(self):
        # El buzón no corre de noche ni en fin de semana, y la corrida completa es a la 1:00.
        for nombre in ("ejecutar_diario.bat", "ejecutar_reintento.bat"):
            texto = (AQUI / "motor" / nombre).read_text(encoding="utf-8")
            self.assertIn('call "%~dp0..\\recoger_buzon.bat" --solo-sin-descarga', texto, nombre)
            self.assertLess(texto.index("--solo-sin-descarga"), texto.index("app\\sat_diario.py"), nombre)

    def test_una_lista_danada_no_detiene_la_corrida(self):
        for contenido in ("{", "[]", '{"rfcs": 3}'):
            SIN_DESCARGA.write_text(contenido, encoding="utf-8")
            self.assertEqual(len(self.por_descargar()), 2, contenido)

    def test_la_corrida_del_sat_no_entra_con_los_marcados(self):
        import logging
        import sat_diario
        self.anotar(200, {"rfcs": ["ZZT020202AA2"]})
        vistos = []

        def procesar(cli, *_, **__):
            vistos.append(cli["rfc"])
            return {"rfc": cli["rfc"], "nombre": "", "metodo": "efirma", "fecha": "31/12/2026 10:00", "alertas": [], "errores": []}

        salida = tempfile.mkdtemp(prefix="zz_test_salida_")
        self.addCleanup(shutil.rmtree, salida, True)
        with mock.patch.dict(os.environ, {"DELGROWSAT_SALIDA": salida}), redirect_stdout(io.StringIO()), \
                mock.patch.object(sat_diario, "procesar_cliente", side_effect=procesar):
            sat_diario.main(["--sin-ventana", "--sin-portal", "--sin-segunda-vuelta"])
            sat_diario.main(["--sin-ventana", "--sin-portal", "--sin-segunda-vuelta", "--solo", "ZZT020202AA2"])
            for manejador in logging.getLogger(self.comun.NOMBRE_APP).handlers[:]:
                manejador.close()
        self.assertEqual(vistos, ["ZZT010101AA1"])

    def test_se_anota_antes_de_registrar_porque_el_registro_lanza_la_descarga(self):
        pasos = []
        entorno = {"DELGROWFLOW_URL": "http://x", "SAT_API_KEY": "k"}
        with mock.patch.dict(os.environ, entorno), mock.patch.object(recoger_buzon, "asegurar_llave", return_value=object()), \
                mock.patch.object(recoger_buzon, "llamar", side_effect=lambda *a: pasos.append("pendientes") or (200, [{"id": 1}])), \
                mock.patch.object(recoger_buzon, "anotar_sin_descarga", side_effect=lambda *a: pasos.append("sin descarga") or 1), \
                mock.patch.object(recoger_buzon, "procesar", side_effect=lambda *a: pasos.append("registrar")), \
                mock.patch.object(recoger_buzon, "atender_orden", return_value=0), \
                mock.patch.object(recoger_buzon, "atender_descargas", return_value=0):
            self.assertEqual(recoger_buzon.main([]), 1)
        self.assertEqual(pasos, ["pendientes", "sin descarga", "registrar"])


class FlujoCompletoTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporal = Path(tempfile.mkdtemp(prefix="zz_test_buzon_"))
        ayudante = cls.temporal / "ayudante.js"
        ayudante.write_text(AYUDANTE_JS, encoding="utf-8")
        cls.registrador = cls.temporal / "registrador_falso.py"
        cls.registrador.write_text(REGISTRADOR_FALSO, encoding="utf-8")
        cls.lanzador = cls.temporal / "lanzador_falso.py"
        cls.lanzador.write_text(LANZADOR_FALSO, encoding="utf-8")
        cls.tareas = cls.temporal / "tareas.txt"
        cls.nodo = subprocess.Popen(
            ["node", str(ayudante), str(BACKEND), CLAVE_PRUEBA, RFC_PRUEBA],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8", cwd=str(BACKEND),
        )
        datos = None
        for linea in cls.nodo.stdout:  # el backend imprime su bitácora: solo vale la línea «@@»
            if linea.startswith("@@"):
                datos = json.loads(linea[2:])
                break
        if datos is None:
            raise RuntimeError("No arrancó el backend de pruebas")
        cls.base = f"http://127.0.0.1:{datos['puerto']}"
        cls.token = datos["token"]
        cls.nombre_cliente = datos["nombre_cliente"]

    @classmethod
    def tearDownClass(cls):
        try:
            cls.nodo.stdin.close()
            cls.nodo.wait(timeout=60)
        finally:
            if cls.nodo.poll() is None:
                cls.nodo.kill()
            shutil.rmtree(cls.temporal, ignore_errors=True)
            recoger_buzon.borrar_llave(SERVICIO_PRUEBA)

    def setUp(self):
        self.orden({"cmd": "reiniciar"})
        recoger_buzon.borrar_llave(SERVICIO_PRUEBA)

    def tearDown(self):
        recoger_buzon.borrar_llave(SERVICIO_PRUEBA)

    def orden(self, datos):
        self.nodo.stdin.write(json.dumps(datos) + "\n")
        self.nodo.stdin.flush()
        for linea in self.nodo.stdout:  # la bitácora del backend también sale por stdout: solo valen las líneas «@@»
            if linea.startswith("@@"):
                return json.loads(linea[2:])
        raise RuntimeError("El ayudante dejó de responder")

    def http(self, metodo, ruta, cuerpo=None, con_sesion=True):
        cabeceras = {"Authorization": f"Bearer {self.token}"} if con_sesion else {"X-Api-Key": CLAVE_PRUEBA}
        datos = None
        if cuerpo is not None:
            datos = json.dumps(cuerpo).encode("utf-8")
            cabeceras["Content-Type"] = "application/json"
        solicitud = urllib.request.Request(self.base + ruta, data=datos, method=metodo, headers=cabeceras)
        with urllib.request.urlopen(solicitud, timeout=30) as r:
            return json.loads(r.read())

    def recoger(self, *extra, modo="ok", esperado=None):
        entorno = {**os.environ, "DELGROWFLOW_URL": self.base, "SAT_API_KEY": CLAVE_PRUEBA,
                   "FALSO_MODO": modo, "FALSO_ESPERADO": json.dumps(esperado or {}), "PYTHONUTF8": "1",
                   "FALSO_TAREAS": str(self.tareas), "DELGROWSAT_SALIDA": str(self.temporal / "salida")}
        return subprocess.run(
            [sys.executable, str(AQUI / "recoger_buzon.py"), "--servicio-llaves", SERVICIO_PRUEBA,
             "--registrador", str(self.registrador), "--lanzador", str(self.lanzador), *extra],
            env=entorno, capture_output=True, text=True, encoding="utf-8", timeout=180,
        )

    def subir_solicitud(self):
        cer, key = generar_efirma()
        paquete = {"key_b64": base64.b64encode(key).decode(), "contrasena": CONTRASENA}
        cifrado = self.orden({"cmd": "cifrar", "texto": paquete})
        creada = self.http("POST", "/sat/efirma/solicitudes", {"cer_b64": base64.b64encode(cer).decode(), **cifrado})
        return creada["id"], cer, paquete

    def test_flujo_completo_sube_llave_recoge_registra_y_borra_lo_cifrado(self):
        primera = self.recoger()
        self.assertEqual(primera.returncode, 0, primera.stdout)
        self.assertIn("Llave del buzón creada", primera.stdout)
        id_solicitud, cer, paquete = self.subir_solicitud()
        esperado = {"cer_b64": base64.b64encode(cer).decode(), "key_b64": paquete["key_b64"],
                    "contrasena": CONTRASENA, "nombre": self.nombre_cliente}
        r = self.recoger(esperado=esperado)
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn(f"Solicitud {id_solicitud} ({RFC_PRUEBA}): registrada", r.stdout, self.orden({"cmd": "fila", "id": id_solicitud}))
        fila = self.orden({"cmd": "fila", "id": id_solicitud})
        self.assertEqual(fila["estado"], "registrado")
        self.assertTrue(fila["procesado"])
        self.assertTrue(fila["nulos"])
        # nada sensible en la salida
        salida = r.stdout + r.stderr + primera.stdout + primera.stderr
        for secreto in (CONTRASENA, paquete["key_b64"], base64.b64encode(cer).decode()):
            self.assertNotIn(secreto, salida)
        # una segunda corrida ya no encuentra pendientes
        otra = self.recoger(esperado=esperado)
        self.assertEqual(otra.returncode, 0, otra.stdout)
        self.assertIsInstance(json.loads(SIN_DESCARGA.read_text(encoding="utf-8"))["rfcs"], list)
        self.assertNotIn("Solicitud", otra.stdout)
        self.assertEqual(self.http("GET", "/sat/buzon/pendientes", con_sesion=False), [])

    def test_la_efirma_registrada_se_descarga_sola(self):
        self.recoger()
        self.subir_solicitud()
        self.tareas.unlink(missing_ok=True)
        r = self.recoger()
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn(f"Start-ScheduledTask -TaskName '{TAREA_REINTENTOS}'", self.tareas.read_text(encoding="utf-8"))
        orden = self.http("GET", "/sat/descarga/orden")["orden"]
        self.assertEqual((orden["estado"], orden["origen"]), ("en_curso", "efirma"))

    def test_contrasena_incorrecta_queda_en_error_con_mensaje_comprensible(self):
        self.recoger()
        id_solicitud, _, _ = self.subir_solicitud()
        r = self.recoger(modo="contrasena")
        self.assertIn("con error", r.stdout)
        fila = self.orden({"cmd": "fila", "id": id_solicitud})
        self.assertEqual(fila["estado"], "error")
        self.assertEqual(fila["mensaje"], "La contraseña no corresponde a la llave privada (.key)")
        self.assertTrue(fila["nulos"])

    def test_una_falla_del_equipo_conserva_la_solicitud_cifrada(self):
        self.recoger()
        id_solicitud, _, _ = self.subir_solicitud()
        r = self.recoger(modo="revienta")
        self.assertIn("se reintentará", r.stdout)
        self.assertNotIn(CONTRASENA, r.stdout + r.stderr)
        fila = self.orden({"cmd": "fila", "id": id_solicitud})
        self.assertEqual((fila["estado"], fila["mensaje"]), ("pendiente", recoger_buzon.MENSAJE_GENERICO))
        self.assertTrue(fila["procesado"])
        self.assertFalse(fila["nulos"])
        self.assertEqual(self.http("GET", "/sat/buzon/pendientes", con_sesion=False), [], "se espera una hora entre intentos")

    def test_llave_rotada_deja_las_pendientes_en_error(self):
        self.recoger()
        id_solicitud, _, _ = self.subir_solicitud()
        r = self.recoger("--rotar-llave")
        self.assertIn("Llave del buzón rotada", r.stdout)
        fila = self.orden({"cmd": "fila", "id": id_solicitud})
        self.assertEqual(fila["estado"], "error")
        self.assertEqual(fila["mensaje"], "No se pudo abrir el paquete; vuelve a subir la e.firma")
        self.assertTrue(fila["nulos"])

    def test_sin_url_o_sin_clave_no_hace_nada_y_avisa(self):
        entorno = {k: v for k, v in os.environ.items() if k not in ("DELGROWFLOW_URL", "SAT_API_KEY")}
        r = subprocess.run(
            [sys.executable, str(AQUI / "recoger_buzon.py"), "--servicio-llaves", SERVICIO_PRUEBA],
            env=entorno, capture_output=True, text=True, encoding="utf-8", timeout=60,
        )
        self.assertEqual(r.returncode, 1)
        self.assertIn("DELGROWFLOW_URL", r.stdout)
        self.assertIsNone(recoger_buzon.cargar_llave(SERVICIO_PRUEBA))


if __name__ == "__main__":
    unittest.main()
