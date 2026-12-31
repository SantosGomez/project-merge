# -*- coding: utf-8 -*-
"""
Corrida diaria del REPSE (rebanada 202c): lee el periodo de renovación de los clientes marcados «Sí» y lo guarda en
Delgrow Flow. La lanza la tarea «DelGrow - Monitoreo REPSE diario» con repse_diario.bat.

Antes recoge los accesos capturados en «Portales» (recoger_accesos.py). Después, un cliente a la vez:
  1. Delgrow Flow consulta el padrón público. Sin registro vigente, no se entra al portal.
  2. e.firma: la del Monitoreo SAT; si falta o venció, la de «Portales».
  3. Entra, lee, sale y manda el resultado (todo en leer_repse.py, con sus bloqueos).

Cuándo se detiene:
  - Un cliente cuya e.firma rechazó el portal no vuelve a entrar hasta que cambie su .cer (o con --solo, a propósito).
  - Dos fallas o rechazos seguidos, un captcha o Delgrow Flow sin responder terminan la corrida; se sigue al día siguiente,
    empezando en otro cliente para que los mismos no dejen siempre fuera a los demás.
  - Tras un captcha no se vuelve a entrar ese día (o con --solo, a propósito).
  - Nunca corren dos a la vez.

La bitácora (_Sistema/Bitácora/repse_AAAAMM.log del Monitoreo SAT) solo lleva fecha, RFC y resultado.

Uso (con el Python del motor, con DELGROWFLOW_URL y SAT_API_KEY en el entorno):
  python repse_diario.py
  python repse_diario.py --solo RFC      un cliente, aunque su e.firma tuviera un rechazo
  python repse_diario.py --visible       con el navegador a la vista
  python repse_diario.py --pedida        la pidió alguien en «Seguridad social»: al terminar lo avisa
"""

import argparse
import base64
import hashlib
import json
import msvcrt
import os
import sys
import time
from contextlib import contextmanager
from datetime import date, datetime

import leer_repse
import pedidos
import recoger_accesos
import recoger_buzon
from leer_repse import Detenido

PAUSA_SEG = 20
FALLAS_SEGUIDAS = 2


def anotar(texto):
    print(texto)
    try:
        comun, rutas = recoger_buzon.modulos_del_motor()
        carpeta = rutas.Rutas(comun.carpeta_salida(comun.cargar_config())).bitacora
        carpeta.mkdir(parents=True, exist_ok=True)
        ahora = datetime.now()
        with open(carpeta / f"repse_{ahora:%Y%m}.log", "a", encoding="utf-8") as f:
            f.write(f"{ahora:%Y-%m-%d %H:%M:%S} {texto}\n")
    except Exception:
        print("No se pudo escribir en la bitácora.")


def dia_de_hoy(hoy=None):
    """Número de día hábil: sube de uno en uno, sin contar sábados ni domingos, que es cuando no corre la tarea."""
    hoy = hoy or date.today()
    return hoy.toordinal() // 7 * 5 + min(hoy.weekday(), 4)


@contextmanager
def candado():
    """Una corrida a la vez. Windows lo suelta solo si el programa se cierra."""
    comun, _ = recoger_buzon.modulos_del_motor()
    with open(comun.datos_locales() / "repse.lock", "a") as f:
        f.seek(0)
        try:
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            raise Detenido("Ya hay otra corrida del REPSE en marcha.") from None
        try:
            yield
        finally:
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)


# ----------------------------------------------------------------------------------------------- rechazos

class Rechazos:
    """Huellas de los .cer (dato público) que el portal rechazó, con su RFC. Sin leer la lista no se entra: podría insistir."""

    def __init__(self):
        comun, _ = recoger_buzon.modulos_del_motor()
        self.archivo = comun.datos_locales() / "repse_rechazos.json"
        try:
            self.huellas = json.loads(self.archivo.read_text(encoding="utf-8")) if self.archivo.exists() else {}
            if not isinstance(self.huellas, dict):
                raise ValueError
        except (OSError, ValueError):
            raise Detenido("No se pudo leer la lista de e.firmas rechazadas de esta PC. Avisa a sistemas.") from None

    @staticmethod
    def huella(datos):
        return hashlib.sha256(datos["cer"]).hexdigest()

    def tiene(self, datos):
        return self.huella(datos) in self.huellas

    def cambiar(self, datos, rechazada):
        if rechazada == self.tiene(datos):
            return
        if rechazada:
            self.huellas[self.huella(datos)] = datos["rfc"]
        else:
            del self.huellas[self.huella(datos)]
        temporal = self.archivo.with_suffix(".tmp")
        temporal.write_text(json.dumps(self.huellas, indent=2), encoding="utf-8")
        os.replace(temporal, self.archivo)


def archivo_de_captcha():
    """Guarda el día del último captcha del portal."""
    comun, _ = recoger_buzon.modulos_del_motor()
    return comun.datos_locales() / "repse_captcha.txt"


# ------------------------------------------------------------------------------------------------ corrida

def leer_copia_de_portales(cliente):
    acceso_id = cliente.get("accesoId")
    return recoger_accesos.leer_copia(recoger_accesos.SERVICIO_ACCESOS, acceso_id) if acceso_id else None


def efirma_del_cliente(cliente):
    """La del Monitoreo SAT o, si no sirve, la de «Portales». Lanza `Detenido` «efirma» si no hay ninguna vigente."""
    try:
        return leer_repse.cargar_efirma(cliente["rfc"])
    except Exception:  # falta, venció o está dañada: se prueba con la otra
        pass
    try:
        copia = leer_copia_de_portales(cliente)
        if copia and copia["portal"] == "repse" and copia["identificador"] == cliente["rfc"]:
            datos = leer_repse.comprobar_efirma(
                base64.b64decode(copia["cer_b64"]), base64.b64decode(copia["key_b64"]), copia["contrasena"])
            if datos["rfc"] == cliente["rfc"]:
                return datos
    except Exception:
        pass
    raise Detenido("sin e.firma vigente en esta PC", "efirma")


def atender(app, cliente, rechazos, visible, forzar):
    """Lee un cliente. Devuelve (resultado, texto para la bitácora)."""
    rfc = cliente["rfc"]
    try:
        app.elegir(rfc, [cliente]).padron()
    except Detenido as e:
        return ("sin_registro", "sin registro vigente en el padrón") if e.codigo == "sin_registro" else ("portal", str(e))
    try:
        datos = efirma_del_cliente(cliente)
    except Detenido as e:
        app.enviar({"error": e.codigo})
        return e.codigo, str(e)
    if rechazos.tiene(datos) and not forzar:
        return "omitido", "la última entrada con esta e.firma se rechazó o se cortó; se espera a que la cambien (o usa --solo)"
    rechazos.cambiar(datos, True)  # antes de entrar: si la PC se apaga a medias, tampoco insiste
    motivo = "rechazada"
    try:
        leido, guardado = app.leer_y_enviar(datos, visible=visible)
        motivo = "ok" if leido["periodo"] and leido["folio"] else "sin_periodo"
        texto = "periodo leído" if motivo == "ok" else "entró, pero no apareció el periodo"
        return (motivo, texto) if guardado else ("sin_guardar", f"{texto}; no se guardó en Delgrow Flow")
    except Detenido as e:
        motivo = e.codigo
        return motivo, str(e)
    except Exception as e:  # solo el tipo: el texto podría citar lo escrito en el formulario
        motivo = "portal"
        return motivo, f"falla inesperada ({type(e).__name__})"
    finally:
        if motivo != "rechazada":
            rechazos.cambiar(datos, False)


def correr(app, clientes, rechazos, visible=False, forzar=False, pausa=PAUSA_SEG, cuenta=None):
    """Recorre los clientes. Devuelve True si todos quedaron bien o no había nada que hacer con ellos. `cuenta` junta los resultados."""
    seguidas, bien, entro = 0, True, False
    for numero, cliente in enumerate(clientes, 1):
        if entro:
            time.sleep(pausa)
        resultado, texto = atender(app, cliente, rechazos, visible, forzar)
        entro = resultado not in ("sin_registro", "efirma", "omitido")
        forzar = False  # solo una vez, aunque haya dos clientes con ese RFC
        anotar(f"{cliente['rfc']}: {texto}")
        bien = bien and resultado in ("ok", "sin_registro")
        if cuenta is not None:
            cuenta.append(resultado)
        if resultado == "captcha":
            archivo_de_captcha().write_text(date.today().isoformat(), encoding="utf-8")
        if entro:  # quien no entró no dice nada del portal
            seguidas = 0 if resultado in ("ok", "sin_periodo") else seguidas + 1
        if resultado == "captcha" or seguidas == FALLAS_SEGUIDAS:
            anotar(f"Corrida terminada antes de tiempo: faltaron {len(clientes) - numero} cliente(s).")
            return False
    return bien


def main(argv=None):
    p = argparse.ArgumentParser(description="Lee el periodo de renovación del REPSE de los clientes marcados «Sí».")
    p.add_argument("--solo", metavar="RFC", help="un cliente, aunque su e.firma tuviera un rechazo")
    p.add_argument("--visible", action="store_true", help="con el navegador a la vista")
    p.add_argument("--pedida", action="store_true", help="la pidió alguien en la app: avisa al terminar")
    args = p.parse_args(argv)
    codigo, estado, mensaje = 1, "error", "La descarga se canceló en la PC."
    try:
        with candado():
            codigo, mensaje = corrida(args)
            estado = "terminada"
    except Detenido as e:
        mensaje = str(e)
        anotar(f"REPSE: no se pudo correr. {e}")
    except KeyboardInterrupt:
        print("Cancelado.")
    except Exception as e:
        mensaje = "Falla inesperada en la PC. Avisa a sistemas."
        anotar(f"REPSE: falla inesperada ({type(e).__name__}).")
    if args.pedida:
        pedidos.avisar("repse", estado, mensaje)
    return codigo


def corrida(args):
    captcha = archivo_de_captcha()
    if not args.solo and captcha.exists() and captcha.read_text(encoding="utf-8").strip() == date.today().isoformat():
        raise Detenido("El portal del REPSE pidió un captcha hoy; se puede volver a pedir mañana.")
    app = leer_repse.App()
    if recoger_accesos.main([]):
        anotar("No se pudieron recoger los accesos de «Portales»; se sigue con los que ya hay.")
    clientes = app.clientes()
    solo = args.solo and args.solo.strip().upper()
    if solo:
        clientes = [c for c in clientes if c["rfc"] == solo]
        if not clientes:
            raise Detenido("Ese RFC no está marcado con «Sí» en ¿Requiere REPSE?.")
    giro = dia_de_hoy() % max(1, len(clientes))
    clientes = clientes[giro:] + clientes[:giro]
    anotar(f"REPSE: {len(clientes)} cliente(s) por revisar.")
    cuenta = []
    bien = correr(app, clientes, Rechazos(), args.visible, forzar=bool(solo), cuenta=cuenta)
    anotar("REPSE: terminado." if bien else "REPSE: terminado con pendientes.")
    return (0 if bien else 1), pedidos.resumen(len(clientes), cuenta)


if __name__ == "__main__":
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    sys.exit(main())
