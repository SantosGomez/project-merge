# -*- coding: utf-8 -*-
"""
Recoge en esta PC las e.firmas que los contadores dejaron en el buzón de Delgrow Flow (rebanada 133).

Cada corrida (la tarea «DelGrow - Monitoreo SAT buzon» la lanza cada 5 minutos):
  1. Si aún no hay par de llaves, genera uno RSA-3072, guarda la privada en el Administrador de credenciales
     de Windows (keyring) y sube la pública (PUT /sat/buzon/llave-publica). `--rotar-llave` genera otro.
  2. Pide las solicitudes pendientes (GET /sat/buzon/pendientes).
     Antes de registrarlas anota a quién no se le descarga la constancia ni la 32-D (GET /sat/buzon/sin-descarga,
     rebanada 208): el registro lanza la descarga y ya debe saltárselos.
  3. Descifra cada una en memoria y la registra con `gestionar_motor.py registrar-efirma`, pasando los datos
     por stdin (nunca por argumentos, disco ni salida).
  4. Reporta el resultado (POST /sat/buzon/solicitudes/:id/resultado); el servidor borra entonces el paquete.
     Si la falla es de este equipo y no de los archivos, pide `reintentar`: el servidor conserva el paquete cifrado
     y lo vuelve a entregar cada hora. El motivo técnico queda en _Sistema/Bitácora/buzon_errores.log.
  5. Pregunta si hay una orden de descarga (GET /sat/buzon/orden, rebanada 174). Si la hay y el motor está
     libre, reporta que la inicia y lanza la tarea «DelGrow - Monitoreo SAT reintentos» (POST /sat/buzon/orden/resultado).
  6. Pregunta si se pidió descargar el REPSE o el IMSS (GET /sat/buzon/descargas, rebanada 206) y lanza su tarea «a pedido»
     (programar_pedidas.ps1), que avisa ella misma cómo terminó.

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
envio.local.cmd). De motor/ solo escribe la lista del paso 2; no modifica las tareas programadas: solo lee su estado y las inicia.

Uso (con el Python del motor: motor\\.venv\\Scripts\\python.exe):
  python recoger_buzon.py
  python recoger_buzon.py --rotar-llave
  python recoger_buzon.py --solo-sin-descarga   (lo llaman ejecutar_diario.bat y ejecutar_reintento.bat)
  python recoger_buzon.py --servicio-llaves OtroServicio --registrador ruta\\otro.py --lanzador ruta\\falso.py   (pruebas)
"""

import argparse
import base64
import http.client
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime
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

# Orden de descarga (rebanada 174). Nada de lo que manda el servidor entra en la línea de comandos.
TAREA_REINTENTOS = "DelGrow - Monitoreo SAT reintentos"
TAREA_DIARIA = "DelGrow - Monitoreo SAT diario"
# Descargas de portales (rebanada 206): sin horario, solo se lanzan desde aquí.
TAREAS_PEDIDAS = {"repse": "DelGrow - REPSE a pedido", "imss": "DelGrow - Opinion IMSS a pedido"}
MENSAJE_LANZADA = "Descarga iniciada en la PC del despacho"
MENSAJE_NO_LANZADA = "No se pudo iniciar la descarga en la PC del despacho. Avisa a sistemas."

# (fragmento del error del motor, mensaje para el contador). Lo que no está aquí es una falla del equipo. Un .cer que el
# motor no puede leer también lo es: el servidor ya comprobó, al recibirlo, que es un certificado con un RFC válido.
TRADUCCIONES = [
    ("contraseña es incorrecta", "La contraseña no corresponde a la llave privada (.key)"),
    ("no corresponde al certificado", "La llave privada (.key) no es la de ese certificado (.cer)"),
    ("no está vigente", "La e.firma no está vigente"),
    ("Certificado de Sello Digital", "Ese certificado es un sello digital (CSD), no una e.firma"),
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


def motivo_del_fallo(stderr):
    """Tipo y lugar de la excepción del registrador. Nunca su texto: podría citar la contraseña o la llave."""
    lugares = re.findall(r'File "([^"]+)", line (\d+)', stderr or "")
    # La excepción es la primera línea sin sangría después del último lugar; las siguientes ya son su texto.
    tipo = re.search(r"^[A-Za-z_][\w.]*", stderr[stderr.rindex('File "'):].split("\n", 1)[-1], re.M) if lugares else None
    if not tipo:
        return "el registrador no dio una respuesta válida"
    return f"{tipo.group()} en {Path(lugares[-1][0]).name}:{lugares[-1][1]}"


def anotar_falla(solicitud, motivo):
    """Agrega el motivo técnico a la bitácora del motor. Si no se puede escribir, no detiene el registro."""
    try:
        comun, rutas = modulos_del_motor()
        carpeta = rutas.Rutas(comun.carpeta_salida(comun.cargar_config())).bitacora
        carpeta.mkdir(parents=True, exist_ok=True)
        with open(carpeta / "buzon_errores.log", "a", encoding="utf-8") as f:
            f.write(f"{datetime.now():%Y-%m-%d %H:%M:%S} Solicitud {solicitud['id']} ({solicitud['rfc']}): {motivo}\n")
    except Exception:
        print("No se pudo escribir en la bitácora del buzón.")


def registrar_en_el_motor(registrador, cer_b64, key_b64, contrasena, nombre, al_fallar=lambda motivo: None):
    """Llama a `registrar-efirma` pasando los datos por stdin. Devuelve (ok, mensaje para el contador).

    Con una falla del equipo el mensaje es MENSAJE_GENERICO y `al_fallar` recibe el motivo técnico.
    """
    entrada = json.dumps(
        {"cer_b64": cer_b64, "key_b64": key_b64, "contrasena": contrasena, "nombre": nombre}, ensure_ascii=False
    )
    # El registrador no necesita la clave de envío ni la dirección del servidor: no se le pasan.
    entorno = {k: v for k, v in os.environ.items() if k not in ("SAT_API_KEY", "DELGROWFLOW_URL")}
    entorno["PYTHONUTF8"] = "1"  # la contraseña puede llevar acentos
    r = None
    try:
        r = subprocess.run(
            [sys.executable, str(registrador), "registrar-efirma"],
            input=entrada, capture_output=True, text=True, encoding="utf-8", timeout=120,
            env=entorno,
        )
        salida = json.loads(r.stdout.strip().splitlines()[-1])
    except (OSError, subprocess.SubprocessError, ValueError, IndexError) as e:
        al_fallar(motivo_del_fallo(r.stderr) if r else type(e).__name__)
        return False, MENSAJE_GENERICO
    if not isinstance(salida, dict):
        al_fallar(motivo_del_fallo(r.stderr))
        return False, MENSAJE_GENERICO
    if salida.get("ok") is True:
        return True, "Registrada en el equipo del motor"
    mensaje = traducir_error(salida.get("error"))
    if mensaje == MENSAJE_GENERICO:
        al_fallar(f"{salida.get('error')} {salida.get('tecnico') or ''}".strip())
    return False, mensaje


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
            solicitud.get("nombre_cliente") or "", lambda motivo: anotar_falla(solicitud, motivo),
        )
    except ValueError as e:
        ok, mensaje = False, str(e)
    reintentar = not ok and mensaje == MENSAJE_GENERICO
    cuerpo = {"ok": ok, "mensaje": mensaje, "reintentar": reintentar}
    codigo, _ = llamar(base, clave, "POST", f"/sat/buzon/solicitudes/{solicitud['id']}/resultado", cuerpo)
    estado = "registrada" if ok else "con una falla del equipo; se reintentará" if reintentar else "con error"
    aviso = "" if codigo == 200 else f" (el servidor respondió {codigo} al reportar)"
    print(f"Solicitud {solicitud['id']} ({solicitud['rfc']}): {estado}{aviso}.")
    return ok


# ---------------------------------------------------------------------------------------- orden de descarga

def ejecutar_powershell(comando, lanzador=None):
    """Devuelve (salió bien, salida). `lanzador` es un script que sustituye a PowerShell en las pruebas."""
    programa = [sys.executable, str(lanzador)] if lanzador else ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command"]
    try:
        r = subprocess.run([*programa, comando], capture_output=True, text=True, errors="replace", timeout=20)
    except (OSError, subprocess.SubprocessError):
        return False, ""
    return r.returncode == 0, r.stdout.strip()


def modulos_del_motor():
    carpeta = str(AQUI / "motor" / "app")
    if carpeta not in sys.path:
        sys.path.insert(0, carpeta)
    import comun
    import rutas

    return comun, rutas


def candado_del_motor():
    """True si el candado del motor dice que hay una corrida en marcha (también las lanzadas a mano)."""
    try:
        comun, rutas = modulos_del_motor()
        return rutas.candado_activo(rutas.Rutas(comun.carpeta_salida(comun.cargar_config()))) is not None
    except Exception:  # sin poder leerlo queda el estado de las tareas
        return False


def hay_corrida_en_marcha(lanzador):
    if candado_del_motor():
        return True
    # `schtasks` responde traducido; el objeto de PowerShell no.
    return any(
        ejecutar_powershell(f"(Get-ScheduledTask -TaskName '{tarea}' -ErrorAction Stop).State", lanzador) == (True, "Running")
        for tarea in (TAREA_REINTENTOS, TAREA_DIARIA)
    )


def atender_orden(base, clave, lanzador):
    """Si hay una orden pendiente y el motor está libre, lo reporta y lanza los reintentos. Devuelve el código de salida."""
    codigo, cuerpo = llamar(base, clave, "GET", "/sat/buzon/orden")
    if codigo == 404:  # el servidor aún no tiene esta versión
        return 0
    if codigo != 200:
        print(f"El servidor respondió {codigo} al pedir la orden de descarga.")
        return 1
    orden = cuerpo.get("orden") if isinstance(cuerpo, dict) else None
    if not orden:
        return 0
    if hay_corrida_en_marcha(lanzador):
        print("Hay una descarga en marcha: la orden queda para la siguiente vuelta.")
        return 0

    def reportar(ok, mensaje):
        return llamar(base, clave, "POST", "/sat/buzon/orden/resultado", {"id": orden["id"], "ok": ok, "mensaje": mensaje})[0]

    # Se reporta antes de lanzar: si hoy no falta nada, los resultados llegan en un segundo y cierran la orden.
    codigo = reportar(True, MENSAJE_LANZADA)
    if codigo != 200:
        print(f"No se inició la descarga: el servidor respondió {codigo} al reportar la orden.")
        return 0
    ok, _ = ejecutar_powershell(f"Start-ScheduledTask -TaskName '{TAREA_REINTENTOS}' -ErrorAction Stop", lanzador)
    if not ok:
        reportar(False, MENSAJE_NO_LANZADA)
    print(f"Orden de descarga: {MENSAJE_LANZADA if ok else MENSAJE_NO_LANZADA}")
    return 0


def anotar_sin_descarga(base, clave):
    """Guarda en esta PC los RFC que el motor se salta. Sin una respuesta buena se queda la lista anterior."""
    try:
        codigo, cuerpo = llamar(base, clave, "GET", "/sat/buzon/sin-descarga")
    except ErrorDeRed as e:
        print(f"{e}; se usa la lista anterior de a quién no descargarle.")
        return 1
    if codigo == 404:  # el servidor aún no tiene esta versión
        return 0
    rfcs = cuerpo.get("rfcs") if isinstance(cuerpo, dict) else None
    if codigo != 200 or not isinstance(rfcs, list) or not all(isinstance(rfc, str) for rfc in rfcs):
        print(f"El servidor respondió {codigo} al pedir a quién no descargarle; se usa la lista anterior.")
        return 1
    comun, _ = modulos_del_motor()
    try:
        if {rfc.upper() for rfc in rfcs} != comun.rfcs_sin_descarga() or not comun.ruta_sin_descarga().exists():
            comun.guardar_sin_descarga(rfcs)
    except OSError as e:
        print(f"No se pudo guardar a quién no descargarle ({type(e).__name__}).")
        return 1
    return 0


def atender_descargas(base, clave, lanzador):
    """Lanza la tarea de cada portal que se haya pedido. Devuelve el código de salida."""
    codigo, pedidas = llamar(base, clave, "GET", "/sat/buzon/descargas")
    if codigo == 404:  # el servidor aún no tiene esta versión
        return 0
    if codigo != 200 or not isinstance(pedidas, dict):
        print(f"El servidor respondió {codigo} al pedir las descargas de portales.")
        return 1
    for portal, tarea in TAREAS_PEDIDAS.items():
        pedida = pedidas.get(portal)
        if not pedida or pedida["estado"] != "pendiente":
            continue

        def reportar(estado, mensaje):
            cuerpo = {"id": pedida["id"], "estado": estado, "mensaje": mensaje}
            return llamar(base, clave, "POST", f"/sat/buzon/descargas/{portal}/resultado", cuerpo)[0]

        # Se reporta antes de lanzar: el programa solo cierra una descarga que ya esté en curso.
        codigo = reportar("en_curso", MENSAJE_LANZADA)
        if codigo != 200:
            print(f"No se inició la descarga de {portal}: el servidor respondió {codigo}.")
            continue
        ok, _ = ejecutar_powershell(f"Start-ScheduledTask -TaskName '{tarea}' -ErrorAction Stop", lanzador)
        if not ok:
            reportar("error", MENSAJE_NO_LANZADA)
        print(f"Descarga de {portal}: {MENSAJE_LANZADA if ok else MENSAJE_NO_LANZADA}")
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(description="Recoge e.firmas del buzón de Delgrow Flow y las registra en el motor.")
    p.add_argument("--rotar-llave", action="store_true", help="genera otro par de llaves y sube la pública")
    p.add_argument("--servicio-llaves", default=os.environ.get("BUZON_SERVICIO_LLAVES") or SERVICIO_POR_OMISION)
    p.add_argument("--registrador", default=str(AQUI / "gestionar_motor.py"), help="script que registra (pruebas)")
    p.add_argument("--solo-sin-descarga", action="store_true", help="solo actualiza a quién no descargarle (antes de cada corrida del SAT)")
    p.add_argument("--lanzador", help="script que sustituye a PowerShell (pruebas)")
    args = p.parse_args(argv)

    base = (os.environ.get("DELGROWFLOW_URL") or "").rstrip("/")
    clave = os.environ.get("SAT_API_KEY") or ""
    if not base or not clave:
        print("Define DELGROWFLOW_URL y SAT_API_KEY (recoger_buzon.bat los toma de envio.local.cmd).")
        return 1
    if args.solo_sin_descarga:
        return anotar_sin_descarga(base, clave)
    try:
        privada = asegurar_llave(args.servicio_llaves, base, clave, args.rotar_llave)
        codigo, pendientes = llamar(base, clave, "GET", "/sat/buzon/pendientes")
        if codigo != 200 or not isinstance(pendientes, list):
            print(f"El servidor respondió {codigo} al pedir las pendientes.")
            return 1
        # Después de pedir las pendientes: la elección se guarda antes que la e.firma, así que ya viene en la lista.
        sin_descarga = anotar_sin_descarga(base, clave)
        for solicitud in pendientes[:MAX_POR_CORRIDA]:
            procesar(base, clave, privada, solicitud, args.registrador)
        codigo = atender_orden(base, clave, args.lanzador)
        return atender_descargas(base, clave, args.lanzador) or codigo or sin_descarga
    except ErrorDeRed as e:
        print(str(e))
        return 1


if __name__ == "__main__":
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    sys.exit(main())
