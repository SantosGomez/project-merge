# -*- coding: utf-8 -*-
"""
Recoge en esta PC los accesos a portales que se capturaron en el formulario del cliente (rebanada 201) y los guarda en
el Administrador de credenciales de Windows, para cuando se automatice cada portal. No entra a ningún portal.

Cada corrida:
  1. Pide lo pendiente (GET /sat/buzon/accesos).
  2. «pendiente»: descifra en memoria con la llave del buzón (la de recoger_buzon.py), comprueba que portal,
     identificador y correo sean los de la fila (en REPSE e IDSE, además, el .cer y el .key) y guarda la copia.
     «borrar»: quita la copia.
  3. Reporta (POST /sat/buzon/accesos/:id/resultado) con la versión que procesó.

Texto cifrado por el navegador, JSON UTF-8: {"portal", "identificador", "contrasena", "correo" (Infonavit),
"key_b64" (REPSE e IDSE)}. Mismo cifrado híbrido que la e.firma.

La llave del buzón NO se crea aquí. Nunca imprime ni registra credenciales ni el texto de una excepción.
La llama repse_diario.py (rebanada 202c) al empezar la corrida diaria.

Uso (con el Python del motor, con DELGROWFLOW_URL y SAT_API_KEY en el entorno):
  python recoger_accesos.py
"""

import argparse
import base64
import json
import os
import sys

import keyring
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

import recoger_buzon

# La variable separa las copias de una prueba local de las de producción: sus números se repiten.
SERVICIO_ACCESOS = os.environ.get("BUZON_SERVICIO_ACCESOS") or "DelGrowFlow-accesos"

MENSAJE_GUARDADO = "Guardado en el equipo del motor"
MENSAJE_BORRADO = "Borrado del equipo del motor"
MENSAJE_PAQUETE = "No se pudo abrir el paquete; vuelve a capturarlo"
MENSAJE_CERTIFICADO = "El certificado (.cer) no es una e.firma vigente con ese RFC"
MENSAJE_GENERICO = "No se pudo guardar el acceso en el equipo del motor. Avisa a sistemas."


class DatosInvalidos(Exception):
    """Falla de lo capturado (no del equipo): el mensaje es fijo y se puede mostrar."""


# ------------------------------------------------------------------------------------------------- copia

def _usuario(acceso_id, parte):
    return f"acceso-{int(acceso_id)}.{parte}"


def _partes(servicio, acceso_id):
    try:
        return int(keyring.get_password(servicio, _usuario(acceso_id, "partes")) or 0)
    except ValueError:
        return 0


def borrar_copia(servicio, acceso_id):
    """Quita la copia de ese acceso; no es error que ya no esté."""
    partes = [*range(_partes(servicio, acceso_id)), "partes"]
    for parte in partes:
        try:
            keyring.delete_password(servicio, _usuario(acceso_id, parte))
        except keyring.errors.PasswordDeleteError:
            if keyring.get_password(servicio, _usuario(acceso_id, parte)) is not None:
                raise


def guardar_copia(servicio, acceso_id, datos):
    texto = json.dumps(datos)  # solo ASCII: cada parte cabe en el Administrador de credenciales
    borrar_copia(servicio, acceso_id)
    trozos = [texto[i:i + recoger_buzon.TAM_PARTE] for i in range(0, len(texto), recoger_buzon.TAM_PARTE)]
    # Primero cuántas son: si algo falla a medias, `borrar_copia` encuentra lo que alcanzó a escribirse.
    keyring.set_password(servicio, _usuario(acceso_id, "partes"), str(len(trozos)))
    for i, trozo in enumerate(trozos):
        keyring.set_password(servicio, _usuario(acceso_id, i), trozo)


def leer_copia(servicio, acceso_id):
    cuantas = _partes(servicio, acceso_id)
    trozos = [keyring.get_password(servicio, _usuario(acceso_id, i)) for i in range(cuantas)]
    if not trozos or any(t is None for t in trozos):
        return None
    return json.loads("".join(trozos))


# ---------------------------------------------------------------------------------------------- recogida

def descifrar(privada, acceso):
    """Abre el paquete del navegador. `recoger_buzon.descifrar_paquete` no sirve: exige un .key siempre."""
    try:
        llave_aes = privada.decrypt(
            base64.b64decode(acceso["llave_cifrada"]),
            padding.OAEP(mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
        )
        claro = AESGCM(llave_aes).decrypt(
            base64.b64decode(acceso["iv"]), base64.b64decode(acceso["paquete_cifrado"]), None
        )
        datos = json.loads(claro.decode("utf-8"))
        if not isinstance(datos, dict):
            raise ValueError
        return datos
    except Exception:  # llave rotada, paquete alterado o formato distinto: nunca se detalla
        raise DatosInvalidos(MENSAJE_PAQUETE) from None


def validar_efirma(acceso, datos):
    """El .cer y el .key son del RFC de la fila, con las mismas reglas del motor."""
    recoger_buzon.modulos_del_motor()  # pone motor/app en la ruta de búsqueda
    import efirma

    try:
        info = efirma.leer_certificado(base64.b64decode(acceso["cer"]))
        if info["rfc"] != acceso["identificador"] or not info["es_fiel"] or not info["vigente"]:
            raise DatosInvalidos(MENSAJE_CERTIFICADO)
        efirma.validar_llave(base64.b64decode(datos["key_b64"]), datos["contrasena"], info)
    except efirma.ErrorEfirma as e:
        mensaje = recoger_buzon.traducir_error(str(e))
        raise DatosInvalidos(MENSAJE_PAQUETE if mensaje == recoger_buzon.MENSAJE_GENERICO else mensaje) from None


def datos_a_guardar(privada, acceso):
    datos = descifrar(privada, acceso)
    coincide = all((datos.get(c) or None) == (acceso.get(c) or None) for c in ("portal", "identificador", "correo"))
    lleva_efirma = acceso["portal"] in ("idse", "repse")
    if not coincide or not datos.get("contrasena") or (lleva_efirma and not datos.get("key_b64")):
        raise DatosInvalidos(MENSAJE_PAQUETE)
    if lleva_efirma:
        validar_efirma(acceso, datos)
        datos["cer_b64"] = acceso["cer"]  # el servidor lo borra al confirmar y hace falta para entrar al portal
    return datos


def atender(servicio, privada, acceso):
    """Guarda o borra una copia. Devuelve (ok, mensaje, reintentar)."""
    try:
        if acceso["estado"] == "borrar":
            borrar_copia(servicio, acceso["id"])
            return True, MENSAJE_BORRADO, False
        guardar_copia(servicio, acceso["id"], datos_a_guardar(privada, acceso))
        return True, MENSAJE_GUARDADO, False
    except DatosInvalidos as e:
        return False, str(e), False
    except Exception as e:  # falla de este equipo: solo el tipo, nunca el texto
        print(f"Acceso {acceso['id']}: falla del equipo ({type(e).__name__}).")
        return False, MENSAJE_GENERICO, True


def main(argv=None):
    p = argparse.ArgumentParser(description="Recoge los accesos a portales y los guarda en esta PC.")
    p.add_argument("--servicio-llaves",
                   default=os.environ.get("BUZON_SERVICIO_LLAVES") or recoger_buzon.SERVICIO_POR_OMISION)
    p.add_argument("--servicio-accesos", default=SERVICIO_ACCESOS)
    args = p.parse_args(argv)

    base = (os.environ.get("DELGROWFLOW_URL") or "").rstrip("/")
    clave = os.environ.get("SAT_API_KEY") or ""
    if not base or not clave:
        print("Define DELGROWFLOW_URL y SAT_API_KEY.")
        return 1
    privada = recoger_buzon.cargar_llave(args.servicio_llaves)
    if privada is None:
        print("Este equipo no tiene la llave del buzón; créala primero con recoger_buzon.py.")
        return 1
    try:
        codigo, accesos = recoger_buzon.llamar(base, clave, "GET", "/sat/buzon/accesos")
        if codigo == 404:  # el servidor aún no tiene esta versión
            return 0
        if codigo != 200 or not isinstance(accesos, list):
            print(f"El servidor respondió {codigo} al pedir los accesos.")
            return 1
        for acceso in accesos:
            ok, mensaje, reintentar = atender(args.servicio_accesos, privada, acceso)
            cuerpo = {"version": acceso["version"], "ok": ok, "mensaje": mensaje, "reintentar": reintentar}
            codigo, _ = recoger_buzon.llamar(base, clave, "POST", f"/sat/buzon/accesos/{acceso['id']}/resultado", cuerpo)
            aviso = "" if codigo == 200 else f" (el servidor respondió {codigo} al reportar)"
            print(f"Acceso {acceso['id']} ({acceso['portal']}): {mensaje}{aviso}.")
    except recoger_buzon.ErrorDeRed as e:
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
