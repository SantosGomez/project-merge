# -*- coding: utf-8 -*-
"""
Recoge en esta PC las e.firmas que los contadores dejaron en el buzón de Delgrow Flow (rebanada 133).

Cada corrida (la tarea «DelGrow - Monitoreo SAT buzon» la lanza cada 5 minutos):
  1. Si aún no hay par de llaves, genera uno RSA-3072, guarda la privada en el Administrador de credenciales
     de Windows (keyring) y sube la pública (PUT /sat/buzon/llave-publica). `--rotar-llave` genera otro.
  2. Pide las solicitudes pendientes (GET /sat/buzon/pendientes).
  3. Descifra cada una en memoria y la registra con `gestionar_motor.py registrar-efirma`, pasando los datos
     por stdin (nunca por argumentos, disco ni salida).
  4. Reporta el resultado (POST /sat/buzon/solicitudes/:id/resultado); el servidor borra entonces el paquete.

FORMATO DE CIFRADO (lo que hace el navegador, 133d, con WebCrypto; todo en base64 estándar):
  - llave_publica: PEM SPKI RSA-3072 (GET /sat/efirma/llave-publica). En WebCrypto se importa con
    importKey('spki', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']).
  - El navegador genera una llave AES-256 aleatoria (32 bytes) y un `iv` aleatorio de 12 bytes.
  - paquete_cifrado = AES-256-GCM(llave AES, iv, texto), sin datos adicionales y con etiqueta de 16 bytes,
    que va AL FINAL del resultado (así lo devuelve crypto.subtle.encrypt: cifrado || etiqueta).
    texto = JSON UTF-8: {"key_b64": "<.key en base64>", "contrasena": "<contraseña>"}.
  - llave_cifrada = RSA-OAEP (SHA-256 y MGF1 con SHA-256, sin etiqueta) de la llave AES de 32 bytes: 384 bytes.
  - El .cer viaja aparte, en claro (cer_b64), porque es público.

Seguridad: nunca imprime contraseñas, llaves ni contenido; el motor se alimenta por stdin. La clave de envío
(SAT_API_KEY) y la dirección (DELGROWFLOW_URL) vienen del entorno (los pone recoger_buzon.bat desde
envio.local.cmd). No modifica nada de motor/.

Uso (con el Python del motor: motor\\.venv\\Scripts\\python.exe):
  python recoger_buzon.py
  python recoger_buzon.py --rotar-llave
  python recoger_buzon.py --servicio-llaves OtroServicio --registrador ruta\\otro.py   (pruebas)
"""

import argparse
import base64
import http.client
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

import keyring
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

AQUI = Path(__file__).resolve().parent
SERVICIO_POR_OMISION = "DelGrowFlow-buzon"
BITS = 3072
# El Administrador de credenciales de Windows rechaza valores de más de ~1280 caracteres: la llave
# privada (PEM de ~2.5 KB) se guarda en partes.
TAM_PARTE = 1000
USUARIO_PARTES = "llave-privada.partes"
# Tope por corrida: 4 x 120 s del registrador = 8 min, dentro del límite de 10 min de la tarea programada.
# Las demás pendientes se recogen en la corrida siguiente (5 minutos después).
MAX_POR_CORRIDA = 4

MENSAJE_PAQUETE = "No se pudo abrir el paquete; vuelve a subir la e.firma"
MENSAJE_GENERICO = "No se pudo registrar la e.firma en el equipo del motor. Avisa a sistemas."

# (fragmento del error del motor, mensaje para el contador)
TRADUCCIONES = [
    ("contraseña es incorrecta", "La contraseña no corresponde a la llave privada (.key)"),
    ("no corresponde al certificado", "La llave privada (.key) no es la de ese certificado (.cer)"),
    ("no está vigente", "La e.firma no está vigente"),
    ("Certificado de Sello Digital", "Ese certificado es un sello digital (CSD), no una e.firma"),
    ("RFC válido", "No se pudo leer un RFC válido del certificado"),
    ("no es un certificado válido", "El archivo .cer no es un certificado válido"),
    ("formato válido", "Los archivos .cer o .key no tienen un formato válido"),
]


# ---------------------------------------------------------------------------------------------- llaves

def _partes(servicio):
    try:
        return int(keyring.get_password(servicio, USUARIO_PARTES) or 0)
    except ValueError:
        return 0


def borrar_llave(servicio):
    """Quita del Administrador de credenciales el par guardado con ese servicio."""
    for i in range(_partes(servicio)):
        try:
            keyring.delete_password(servicio, f"llave-privada.{i}")
        except keyring.errors.PasswordDeleteError:
            pass
    try:
        keyring.delete_password(servicio, USUARIO_PARTES)
    except keyring.errors.PasswordDeleteError:
        pass


def guardar_llave(servicio, privada):
    pem = privada.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    ).decode("ascii")
    borrar_llave(servicio)
    trozos = [pem[i:i + TAM_PARTE] for i in range(0, len(pem), TAM_PARTE)]
    for i, trozo in enumerate(trozos):
        keyring.set_password(servicio, f"llave-privada.{i}", trozo)
    keyring.set_password(servicio, USUARIO_PARTES, str(len(trozos)))


def cargar_llave(servicio):
    """La llave privada guardada, o None si no hay (o está incompleta)."""
    cuantas = _partes(servicio)
    if cuantas == 0:
        return None
    trozos = [keyring.get_password(servicio, f"llave-privada.{i}") for i in range(cuantas)]
    if any(t is None for t in trozos):
        return None
    try:
        return serialization.load_pem_private_key("".join(trozos).encode("ascii"), password=None)
    except ValueError:
        return None


def pem_publica(privada):
    return privada.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    ).decode("ascii")


# ----------------------------------------------------------------------------------------------- cifrado

def descifrar_paquete(privada, llave_cifrada, iv, paquete_cifrado):
    """Abre el paquete como lo arma el navegador. Devuelve el dict {key_b64, contrasena}; ValueError si no se puede."""
    if len(llave_cifrada) != 384 or len(iv) != 12 or len(paquete_cifrado) < 17:
        raise ValueError(MENSAJE_PAQUETE)
    try:
        llave_aes = privada.decrypt(
            llave_cifrada,
            padding.OAEP(mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
        )
        datos = json.loads(AESGCM(llave_aes).decrypt(iv, paquete_cifrado, None).decode("utf-8"))
        if not isinstance(datos, dict) or not datos.get("key_b64") or not datos.get("contrasena"):
            raise ValueError("paquete incompleto")
        return datos
    except Exception as e:  # llave rotada, paquete alterado o formato distinto: nunca se detalla
        raise ValueError(MENSAJE_PAQUETE) from e


# ---------------------------------------------------------------------------------------------- registro

def traducir_error(error):
    for fragmento, mensaje in TRADUCCIONES:
        if fragmento in (error or ""):
            return mensaje
    return MENSAJE_GENERICO


def registrar_en_el_motor(registrador, cer_b64, key_b64, contrasena, nombre):
    """Llama a `registrar-efirma` pasando los datos por stdin. Devuelve (ok, mensaje para el contador)."""
    entrada = json.dumps(
        {"cer_b64": cer_b64, "key_b64": key_b64, "contrasena": contrasena, "nombre": nombre}, ensure_ascii=False
    )
    # El registrador no necesita la clave de envío ni la dirección del servidor: no se le pasan.
    entorno = {k: v for k, v in os.environ.items() if k not in ("SAT_API_KEY", "DELGROWFLOW_URL")}
    entorno["PYTHONUTF8"] = "1"  # la contraseña puede llevar acentos
    try:
        r = subprocess.run(
            [sys.executable, str(registrador), "registrar-efirma"],
            input=entrada, capture_output=True, text=True, encoding="utf-8", timeout=120,
            env=entorno,
        )
        salida = json.loads(r.stdout.strip().splitlines()[-1])
    except (OSError, subprocess.SubprocessError, ValueError, IndexError):
        return False, MENSAJE_GENERICO
    if not isinstance(salida, dict):
        return False, MENSAJE_GENERICO
    if salida.get("ok") is True:
        return True, "Registrada en el equipo del motor"
    return False, traducir_error(salida.get("error"))


# ---------------------------------------------------------------------------------------------------- red

class ErrorDeRed(Exception):
    pass


def llamar(base, clave, metodo, ruta, cuerpo=None):
    """Devuelve (código, cuerpo JSON). Los códigos 4xx se devuelven; la falta de conexión o un 5xx lanzan ErrorDeRed."""
    datos = json.dumps(cuerpo).encode("utf-8") if cuerpo is not None else None
    cabeceras = {"X-Api-Key": clave}
    if datos is not None:
        cabeceras["Content-Type"] = "application/json"
    solicitud = urllib.request.Request(base + ruta, data=datos, method=metodo, headers=cabeceras)
    try:
        with urllib.request.urlopen(solicitud, timeout=60) as r:
            codigo, crudo = r.status, r.read()
    except urllib.error.HTTPError as e:
        codigo, crudo = e.code, e.read()
    except urllib.error.URLError as e:
        raise ErrorDeRed(f"No se pudo conectar con {base}: {e.reason}") from e
    except (OSError, http.client.HTTPException) as e:  # tiempo agotado, conexión cortada a media respuesta
        raise ErrorDeRed(f"No se pudo conectar con {base}: {type(e).__name__}") from e
    if codigo >= 500:
        raise ErrorDeRed(f"El servidor respondió {codigo} en {metodo} {ruta}")
    try:
        return codigo, json.loads(crudo or b"null")
    except ValueError:
        return codigo, None


def subir_llave_publica(base, clave, privada):
    codigo, cuerpo = llamar(base, clave, "PUT", "/sat/buzon/llave-publica", {"llave_publica": pem_publica(privada)})
    if codigo != 200:
        raise ErrorDeRed(f"El servidor no aceptó la llave pública (código {codigo})")


def asegurar_llave(servicio, base, clave, rotar):
    """Devuelve la llave privada; si no había (o se pidió rotar) genera otra y sube la pública antes de guardarla."""
    privada = None if rotar else cargar_llave(servicio)
    if privada is not None:
        return privada
    nueva = rsa.generate_private_key(public_exponent=65537, key_size=BITS)
    subir_llave_publica(base, clave, nueva)
    guardar_llave(servicio, nueva)
    print("Llave del buzón " + ("rotada." if rotar else "creada.") + " Se subió la llave pública.")
    return nueva


def procesar(base, clave, privada, solicitud, registrador):
    """Descifra y registra una solicitud, y reporta el resultado. Devuelve True si quedó registrada."""
    try:
        paquete = descifrar_paquete(
            privada,
            base64.b64decode(solicitud["llave_cifrada"]),
            base64.b64decode(solicitud["iv"]),
            base64.b64decode(solicitud["paquete_cifrado"]),
        )
        ok, mensaje = registrar_en_el_motor(
            registrador, solicitud["cer"], paquete["key_b64"], paquete["contrasena"],
            solicitud.get("nombre_cliente") or "",
        )
    except ValueError as e:
        ok, mensaje = False, str(e)
    codigo, _ = llamar(base, clave, "POST", f"/sat/buzon/solicitudes/{solicitud['id']}/resultado", {"ok": ok, "mensaje": mensaje})
    estado = "registrada" if ok else "con error"
    aviso = "" if codigo == 200 else f" (el servidor respondió {codigo} al reportar)"
    print(f"Solicitud {solicitud['id']} ({solicitud['rfc']}): {estado}{aviso}.")
    return ok


def main(argv=None):
    p = argparse.ArgumentParser(description="Recoge e.firmas del buzón de Delgrow Flow y las registra en el motor.")
    p.add_argument("--rotar-llave", action="store_true", help="genera otro par de llaves y sube la pública")
    p.add_argument("--servicio-llaves", default=os.environ.get("BUZON_SERVICIO_LLAVES") or SERVICIO_POR_OMISION)
    p.add_argument("--registrador", default=str(AQUI / "gestionar_motor.py"), help="script que registra (pruebas)")
    args = p.parse_args(argv)

    base = (os.environ.get("DELGROWFLOW_URL") or "").rstrip("/")
    clave = os.environ.get("SAT_API_KEY") or ""
    if not base or not clave:
        print("Define DELGROWFLOW_URL y SAT_API_KEY (recoger_buzon.bat los toma de envio.local.cmd).")
        return 1
    try:
        privada = asegurar_llave(args.servicio_llaves, base, clave, args.rotar_llave)
        codigo, pendientes = llamar(base, clave, "GET", "/sat/buzon/pendientes")
        if codigo != 200 or not isinstance(pendientes, list):
            print(f"El servidor respondió {codigo} al pedir las pendientes.")
            return 1
        for solicitud in pendientes[:MAX_POR_CORRIDA]:
            procesar(base, clave, privada, solicitud, args.registrador)
    except ErrorDeRed as e:
        print(str(e))
        return 1
    return 0


if __name__ == "__main__":
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    sys.exit(main())
