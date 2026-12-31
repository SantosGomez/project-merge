# -*- coding: utf-8 -*-
"""
Corrida diaria del IMSS (rebanada 204c): descarga la opinión de cumplimiento de los clientes con «¿Descargar opinión del IMSS?» en «Sí»
y la guarda en Delgrow Flow. La lanza la tarea «DelGrow - Opinion IMSS diaria» con imss_diario.bat.

Por cliente: comprueba que siga marcado y sin opinión de hoy, toma su e.firma del Monitoreo SAT, entra, descarga, sale y envía el PDF (todo en
leer_imss.py, con sus bloqueos). La copia de esta PC se borra al guardarse en Delgrow Flow.

Cuándo no entra o se detiene:
  - Una opinión al día por cliente. Si en esta PC ya se pidió una hoy, a mano o con el botón del visor, se envía esa.
  - La segunda corrida del día solo va con quienes fallaron en la primera; si aquella se cortó, sigue con los que faltaban.
  - Una e.firma rechazada no vuelve a entrar hasta que cambie su .cer (o con --solo, a propósito).
  - Un Buzón sin activar se prueba solo los lunes.
  - Un captcha o bloqueo termina el día. Dos fallas seguidas terminan la corrida.
  - Si la página quiso sacar la contraseña o el .key, no vuelve a entrar con nadie hasta una corrida correcta con --solo.
  - TOPE clientes por corrida. Con más marcados, cada día empieza en otro para que todos pasen.

La bitácora (_Sistema/Bitácora/imss_AAAAMM.log del Monitoreo SAT) solo lleva fecha, RFC y resultado, con el motivo que dé el IMSS.

Uso (con el Python del motor, con DELGROWFLOW_URL y SAT_API_KEY en el entorno):
  python imss_diario.py
  python imss_diario.py --solo RFC      un cliente marcado, aunque su e.firma tuviera un rechazo
  python imss_diario.py --pedida        la pidió alguien en «Seguridad social»: va con todos los que no tienen opinión de hoy y lo avisa al terminar
"""

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime

import leer_imss
import leer_repse
import pedidos
import recoger_buzon
from leer_repse import Detenido
from repse_diario import Rechazos, dia_de_hoy

PAUSA_SEG = 20
FALLAS_SEGUIDAS = 2
TOPE = 35
LIMITE_SEG = 100 * 60  # pasado este tiempo no empieza otro: la tarea corta a las 2 h y podría dejar una sesión abierta
ESPERA_CANDADO_SEG = 5 * 60  # si alguien está usando el botón del visor, se espera a que termine
# La variable separa las copias de una descarga local: enviarlas borra la de esta PC, y la de producción aún puede faltar por enviar.
COPIAS, COPIAS_A_MANO = os.environ.get("IMSS_COPIAS") or "imss_diario", "imss_pruebas"
SE_REINTENTAN = {"portal", "sin_guardar"}


def carpeta_de_bitacora():
    comun, rutas = recoger_buzon.modulos_del_motor()
    return rutas.Rutas(comun.carpeta_salida(comun.cargar_config())).bitacora


def anotar(texto):
    print(texto)
    try:
        carpeta = carpeta_de_bitacora()
        carpeta.mkdir(parents=True, exist_ok=True)
        ahora = datetime.now()
        with open(carpeta / f"imss_{ahora:%Y%m}.log", "a", encoding="utf-8") as f:
            f.write(f"{ahora:%Y-%m-%d %H:%M:%S} {texto}\n")
    except Exception:
        print("No se pudo escribir en la bitácora.")


class App(leer_imss.App):
    """Delgrow Flow: a quién descargar, y cómo le fue."""

    def pedir(self, metodo, ruta, cuerpo=None):
        try:
            return recoger_buzon.llamar(self.base, self.clave, metodo, ruta, cuerpo)
        except recoger_buzon.ErrorDeRed as e:
            raise Detenido(f"{e}.") from None

    def clientes(self):
        codigo, lista = self.pedir("GET", "/sat/buzon/imss")
        if codigo != 200 or not isinstance(lista, list):
            raise Detenido(f"Delgrow Flow respondió {codigo} al pedir los clientes.")
        return lista

    def avisar_falla(self, cliente, motivo):
        """Para que se vea en el visor. Si no se puede, queda en la bitácora."""
        try:
            self.pedir("POST", f"/sat/buzon/imss/{cliente['clienteId']}/resultado", {"rfc": cliente["rfc"], "error": motivo})
        except Detenido:
            pass


class Estado:
    """Lo que esta PC recuerda entre corridas. Sin poder leerlo no se entra: podría insistir con una e.firma rechazada."""

    def __init__(self):
        comun, _ = recoger_buzon.modulos_del_motor()
        self.archivo = comun.datos_locales() / "imss_diario.json"
        # dia y completa: la primera corrida; fallaron: para la segunda; rechazos: huella del .cer (dato público) → RFC.
        self.datos = {"dia": None, "completa": False, "captcha": False, "fallaron": [], "rechazos": {}, "fuga": False}
        try:
            if self.archivo.exists():
                self.datos.update(json.loads(self.archivo.read_text(encoding="utf-8")))
        except (OSError, ValueError, TypeError):
            raise Detenido("No se pudo leer lo que recuerda esta PC de las corridas del IMSS. Avisa a sistemas.") from None

    def __getitem__(self, clave):
        return self.datos[clave]

    def cambiar(self, **cambios):
        self.datos.update(cambios)
        temporal = self.archivo.with_suffix(".tmp")
        temporal.write_text(json.dumps(self.datos, indent=2), encoding="utf-8")
        os.replace(temporal, self.archivo)

    def rechazo(self, efirma, rechazada):
        rechazos = {h: rfc for h, rfc in self["rechazos"].items() if h != Rechazos.huella(efirma)}
        if rechazada:
            rechazos[Rechazos.huella(efirma)] = efirma["rfc"]
        if rechazos != self["rechazos"]:
            self.cambiar(rechazos=rechazos)


def hoy():
    return f"{datetime.now():%Y-%m-%d}"


def copia_de_hoy(rfc):
    """(ruta, fecha) de la última opinión que esta PC ya pidió hoy, o None."""
    comun, _ = recoger_buzon.modulos_del_motor()
    halladas = []
    for carpeta in (COPIAS, COPIAS_A_MANO):
        for ruta in (comun.datos_locales() / carpeta).glob(f"*_IMSS_{datetime.now():%Y%m%d}_*.pdf"):
            m = re.fullmatch(re.escape(rfc) + r"_IMSS_(\d{8}_\d{6})\.pdf", ruta.name)
            if m:
                halladas.append((datetime.strptime(m[1], "%Y%m%d_%H%M%S"), ruta))
    return max(halladas)[::-1] if halladas else None


def enviar(app, rfc, ruta, fecha, leido):
    """Envía un PDF ya guardado en esta PC y, si la copia es de la corrida diaria, la borra."""
    if not app.enviar(rfc, fecha, leido):
        return "sin_guardar", "se descargó, pero no se guardó en Delgrow Flow; se vuelve a enviar en la siguiente corrida de hoy"
    if ruta.parent.name == COPIAS:
        ruta.unlink(missing_ok=True)
    sentido = leer_imss.sentido_del_pdf(leido["pdf"]) or leido["sentido"]
    return "ok", f"opinión {sentido.replace('_', ' ') if sentido else 'guardada, sin reconocer si es positiva o negativa'}"


def atender(app, estado, cliente, forzar):
    """Descarga la de un cliente. Devuelve (resultado, texto para la bitácora, si entró al portal)."""
    rfc = cliente["rfc"]
    copia = copia_de_hoy(rfc)
    if copia:
        ruta, fecha = copia
        return *enviar(app, rfc, ruta, fecha, {"pdf": ruta.read_bytes(), "sentido": None, "vigencia": None}), False
    try:
        datos = leer_repse.cargar_efirma(rfc)
    except Exception:  # falta, venció o está dañada; el texto podría citar rutas
        return "efirma", "sin e.firma vigente en el Monitoreo SAT de esta PC", False
    if Rechazos.huella(datos) in estado["rechazos"] and not forzar:
        return "omitido", "el IMSS rechazó esta e.firma; se espera a que la cambien (o usa --solo)", False
    try:
        leido = leer_imss.leer_opinion(datos)
    except Detenido as e:
        if e.codigo == "rechazada":
            estado.rechazo(datos, True)
        return e.codigo, str(e), True
    except Exception as e:  # solo el tipo: el texto podría citar lo escrito en el formulario
        return "portal", f"falla inesperada ({type(e).__name__})", True
    fecha = datetime.now()
    estado.rechazo(datos, False)
    return *enviar(app, rfc, leer_imss.guardar(leido["pdf"], rfc, COPIAS), fecha, leido), True


def correr(app, estado, clientes, forzar=False, cuenta=None):
    """Recorre los clientes. Devuelve True si no quedó nada pendiente. `cuenta` junta los resultados."""
    inicio, seguidas, bien, entro = time.monotonic(), 0, True, False
    for numero, elegido in enumerate(clientes, 1):
        if time.monotonic() - inicio >= LIMITE_SEG:
            anotar(f"Se acabó el tiempo de la corrida: faltaron {len(clientes) - numero + 1} cliente(s).")
            return False
        if entro:
            time.sleep(PAUSA_SEG)
        # Otra vez la lista: en una corrida larga alguien pudo quitar la marca o pedir la opinión con el botón.
        cliente = next((c for c in app.clientes() if (c["clienteId"], c["rfc"]) == (elegido["clienteId"], elegido["rfc"])), None)
        if not cliente or cliente["ultima"] == hoy():
            entro = False
            continue
        resultado, texto, entro = atender(app, estado, cliente, forzar)
        anotar(f"{cliente['rfc']}: {texto}")
        bien = bien and resultado in ("ok", "omitido")
        if cuenta is not None:
            cuenta.append(resultado)
        if resultado in SE_REINTENTAN:
            estado.cambiar(fallaron=[*estado["fallaron"], cliente["rfc"]])
        if resultado not in ("ok", "omitido", "sin_guardar"):
            app.avisar_falla(cliente, resultado)
        if resultado == "omitido" and cliente["error"] != "rechazada":
            app.avisar_falla(cliente, "rechazada")  # el primer aviso pudo no llegar
        if resultado == "fuga":
            estado.cambiar(fuga=True)
        if forzar and entro and resultado == "ok":
            estado.cambiar(fuga=False)
        if resultado == "captcha":
            estado.cambiar(captcha=True, dia=hoy(), completa=estado["completa"] and estado["dia"] == hoy())
        if entro:  # quien no entró no dice nada del portal; con el Buzón sin activar, el portal sí contestó
            seguidas = 0 if resultado in ("ok", "sin_activar") else seguidas + 1
        if resultado in ("captcha", "fuga") or seguidas == FALLAS_SEGUIDAS:
            anotar(f"Corrida terminada antes de tiempo: faltaron {len(clientes) - numero} cliente(s).")
            return False
    return bien


def elegir(estado, clientes, pedida=False):
    """A quién le toca en esta corrida. Con `pedida`, a todos los que no tienen opinión de hoy."""
    if pedida and estado["dia"] == hoy() and estado["captcha"]:
        raise Detenido("El IMSS pidió un captcha hoy; se puede volver a pedir mañana.")
    if not pedida and estado["dia"] == hoy() and estado["completa"]:
        fallaron = estado["fallaron"]
        estado.cambiar(fallaron=[])
        return [] if estado["captcha"] else [c for c in clientes if c["rfc"] in fallaron]
    if estado["dia"] != hoy():
        estado.cambiar(dia=hoy(), completa=False, captcha=False, fallaron=[])
    elif estado["captcha"]:
        return []
    # Con más clientes que el tope, cada día se avanza un tope completo; con menos, solo cambia quién va primero.
    giro = dia_de_hoy(datetime.now().date()) * (TOPE if len(clientes) > TOPE else 1) % max(1, len(clientes))
    lunes = datetime.now().weekday() == 0
    pendientes = [c for c in clientes[giro:] + clientes[:giro] if c["ultima"] != hoy() and (pedida or lunes or c["error"] != "sin_activar")]
    if len(pendientes) > TOPE:
        anotar(f"IMSS: hay {len(pendientes)} clientes pendientes; en esta corrida van {TOPE}.")
    return pendientes


def corrida(args):
    app, estado = App(), Estado()
    solo = args.solo and args.solo.strip().upper()
    if estado["fuga"] and not solo:
        raise Detenido("La página del IMSS quiso sacar la contraseña o el .key en una corrida anterior. Sistemas debe revisarlo y probar con --solo.")
    clientes = list({c["rfc"]: c for c in reversed(app.clientes())}.values())[::-1]  # un RFC repetido entra una vez
    if solo:
        clientes = [c for c in clientes if c["rfc"] == solo]
        if not clientes:
            raise Detenido("Ese RFC no está marcado con «Sí» en ¿Descargar opinión del IMSS?.")
    else:
        clientes = elegir(estado, clientes, args.pedida)
    faltan = max(0, len(clientes) - TOPE)
    clientes = clientes[:TOPE]
    anotar(f"IMSS: {len(clientes)} cliente(s) por revisar.")
    cuenta = []
    bien = correr(app, estado, clientes, forzar=bool(solo), cuenta=cuenta)
    if not solo and not args.pedida:  # una pedida no gasta la corrida del día
        estado.cambiar(completa=True)
    anotar("IMSS: terminado." if bien else "IMSS: terminado con pendientes.")
    return (0 if bien else 1), pedidos.resumen(len(clientes), cuenta, faltan)


def main(argv=None):
    p = argparse.ArgumentParser(description="Descarga la opinión del IMSS de los clientes marcados «Sí».")
    p.add_argument("--solo", metavar="RFC", help="un cliente marcado, aunque su e.firma tuviera un rechazo")
    p.add_argument("--pedida", action="store_true", help="la pidió alguien en la app: avisa al terminar")
    args = p.parse_args(argv)
    codigo, resultado, mensaje = 1, "error", "La descarga se canceló en la PC."
    try:
        with leer_imss.candado(ESPERA_CANDADO_SEG):
            codigo, mensaje = corrida(args)
            resultado = "terminada"
    except Detenido as e:
        mensaje = str(e)
        anotar(f"IMSS: no se pudo correr. {e}")
    except KeyboardInterrupt:
        print("Cancelado.")
    except Exception as e:
        mensaje = "Falla inesperada en la PC. Avisa a sistemas."
        anotar(f"IMSS: falla inesperada ({type(e).__name__}).")
    if args.pedida:
        pedidos.avisar("imss", resultado, mensaje)
    return codigo


if __name__ == "__main__":
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    sys.exit(main())
