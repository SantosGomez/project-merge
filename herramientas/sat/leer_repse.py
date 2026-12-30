# -*- coding: utf-8 -*-
"""
Rebanada 202: entra al portal del REPSE con la e.firma de UN cliente y muestra su periodo de renovación.
La corre una persona, con el navegador a la vista (o --sin-ventana). Solo muestra el resultado; con --enviar, además lo guarda en Delgrow Flow.
No está en ninguna tarea.

OJO: el portal recibe el .cer, el .key y la contraseña (así funciona su acceso). Úsalo solo con permiso del cliente.

Orden:
  1. Toma la e.firma registrada en el Monitoreo SAT de esta PC, o los archivos que elijas (--archivos), y comprueba aquí que esté vigente y que la contraseña abra
     el .key: una contraseña mala nunca llega al portal.
  2. Consulta el padrón público por RFC. Si no hay registro vigente, termina: el mismo acceso sirve para registrarse.
  3. Pide confirmación, entra, lee «Periodo de renovación» y «Folio Repse» y cierra la sesión.

Solo lectura, por bloqueo: el navegador rechaza lo que no esté en PAGINAS o ACCESO y todo servidor que no sea el portal, y desde
que hay sesión no ejecuta JavaScript. En la pantalla del registro está «Cancelar registro»: el programa no pulsa nada ahí. No
pulses tú nada mientras corre.

Un solo intento, sin disfrazar el navegador: si hay captcha, bloqueo o rechazo, se detiene.
Nunca imprime la contraseña, las rutas de la e.firma ni el texto de una excepción (Playwright cita lo que se escribió).

Uso (con el Python del motor):
  python leer_repse.py --lista
  python leer_repse.py RFC
  python leer_repse.py --archivos
  python leer_repse.py RFC --enviar      (o --archivos --enviar; con DELGROWFLOW_URL y SAT_API_KEY en el entorno)
"""

import argparse
import json
import os
import re
import subprocess
import sys
import time
from calendar import monthrange
from datetime import date
from getpass import getpass
from pathlib import Path
from urllib.parse import urlsplit

import recoger_buzon

PORTAL = "https://repse.stps.gob.mx"
PADRON = Path(__file__).resolve().parents[2] / "Backend" / "src" / "utils" / "padronRepse.js"
ACCESO = "/autenticar-publico"
SALIDA = "/cerrar-sesion"
REGISTRO = "/vista-registro"
PAGINAS = {"/", REGISTRO, SALIDA}
ARCHIVOS_DEL_SITIO = ("/build/", "/resources/")
ESPERA_MS = 60_000
# Página cambiada, tiempo agotado, formulario vencido o demasiadas entradas. En la duda se toma como rechazo: no insiste.
NO_ES_RECHAZO = (404, 405, 408, 419, 429)

PERIODO = re.compile(r"Periodo de renovaci[oó]n\s*:+\s*(\d{4}-\d{2}-\d{2})\s+al\s+(\d{4}-\d{2}-\d{2})", re.I)
FOLIO = re.compile(r"Folio\s+Repse\s*:+\s*(\d+)", re.I)
HAY_CAPTCHA = "iframe[src*='captcha' i], iframe[src*='turnstile' i], script[src*='captcha' i], script[src*='turnstile' i], " \
              "[class*='captcha' i], [class*='turnstile' i]"


class Detenido(Exception):
    """La prueba no puede seguir: el mensaje es fijo y se puede mostrar. `codigo` es el motivo que se guarda en la app."""

    def __init__(self, mensaje, codigo="portal"):
        super().__init__(mensaje)
        self.codigo = codigo


# --------------------------------------------------------------------------------------- e.firma y padrón

def clientes_con_efirma():
    comun, _ = recoger_buzon.modulos_del_motor()
    return [c for c in comun.cargar_clientes() if c.get("metodo") == "efirma"]


def cargar_efirma(rfc):
    """La e.firma del Monitoreo SAT, comprobada en esta PC. Devuelve {"rfc", "nombre", "cer", "key", "contrasena"}."""
    comun, _ = recoger_buzon.modulos_del_motor()
    cliente = next((c for c in clientes_con_efirma() if c["rfc"].upper() == rfc), None)
    if cliente is None:
        raise Detenido("Ese RFC no tiene e.firma en el Monitoreo SAT de esta PC. Usa --lista para ver los que sí, o --archivos.")
    contrasena = comun.leer_contrasena(comun.SERVICIO_EFIRMA, rfc)
    if not contrasena:
        raise Detenido("Falta la contraseña de esa e.firma en esta PC. Vuelve a registrarla en Monitoreo SAT.")
    datos = comprobar_efirma(*leer_archivos(cliente["cer"], cliente["key"]), contrasena)
    if datos["rfc"] != rfc:
        raise Detenido("El certificado guardado no es de ese RFC.")
    return datos


def pedir_efirma():
    """La e.firma de archivos elegidos por la persona. Nada se copia ni se guarda; la contraseña no se ve al escribirla."""
    recoger_buzon.modulos_del_motor()
    from registrar_cliente import elegir_archivo

    cer = elegir_archivo("Selecciona el certificado (.cer)", [("Certificado", "*.cer")])
    key = cer and elegir_archivo("Selecciona la clave privada (.key)", [("Clave privada", "*.key")])
    if not key:
        raise Detenido("Faltó elegir un archivo.")
    return comprobar_efirma(*leer_archivos(cer, key), getpass("Contraseña de la e.firma (no se ve al escribir): "))


def leer_archivos(ruta_cer, ruta_key):
    try:
        return Path(ruta_cer).read_bytes(), Path(ruta_key).read_bytes()
    except OSError:
        raise Detenido("No se pudieron leer los archivos de la e.firma.") from None


def comprobar_efirma(cer, key, contrasena):
    """La e.firma es vigente y la contraseña abre el .key. Una contraseña mala nunca llega al portal."""
    import efirma

    try:
        info = efirma.leer_certificado(cer)
        if not info["rfc"] or not info["es_fiel"]:
            raise Detenido("El certificado no es una e.firma.")
        if not info["vigente"]:
            raise Detenido("La e.firma ya no está vigente.")
        efirma.validar_llave(key, contrasena, info)
    except efirma.ErrorEfirma:
        raise Detenido("La contraseña no abre el .key, o los archivos no son el .cer y el .key de la misma e.firma.") from None
    return {"rfc": info["rfc"], "nombre": info["nombre"], "cer": cer, "key": key, "contrasena": contrasena}


CONSULTA = """
const { consultarPadron } = require(process.argv[1]);
consultarPadron(process.argv[2]).then(
  (r) => process.stdout.write(JSON.stringify(r)),
  () => process.exit(1)
);
"""


def consultar_padron(rfc):
    """El registro del cliente en el padrón público, con la misma consulta de la vista REPSE."""
    try:
        r = subprocess.run(["node", "-e", CONSULTA, str(PADRON), rfc], capture_output=True, text=True,
                           encoding="utf-8", timeout=60)
        registro = json.loads(r.stdout) if r.returncode == 0 else None
    except (OSError, subprocess.TimeoutExpired, ValueError):
        registro = None
    return exigir_vigente(registro)


def exigir_vigente(registro):
    if not registro:
        raise Detenido("El padrón público no respondió. No se entró al portal; inténtalo más tarde.")
    if registro["resultado"] != "vigente":
        raise Detenido("El padrón público no muestra un registro vigente de ese RFC. No se entró al portal.", "sin_registro")
    return registro


# -------------------------------------------------------------------------------------- Delgrow Flow (--enviar)

class App:
    """Las rutas del motor para un cliente. Solo salen el RFC, el periodo, el folio o el motivo de la falla."""

    def __init__(self):
        self.base, self.clave = (os.environ.get("DELGROWFLOW_URL") or "").rstrip("/"), os.environ.get("SAT_API_KEY") or ""
        if not self.base or not self.clave:
            raise Detenido("Para --enviar faltan DELGROWFLOW_URL y SAT_API_KEY. No se entró al portal.")

    def clientes(self):
        """Los marcados «Sí» en la app: [{"clienteId", "rfc", "accesoId"}]."""
        codigo, clientes = self.llamar("GET", "")
        if codigo != 200:
            raise Detenido(f"Delgrow Flow respondió {codigo}: revisa la clave y que el servidor esté actualizado. "
                           "No se entró al portal.")
        return clientes

    def elegir(self, rfc, clientes=None):
        cliente = next((c for c in (self.clientes() if clientes is None else clientes) if c["rfc"] == rfc), None)
        if cliente is None:
            raise Detenido("En Delgrow Flow ese RFC no está marcado con «Sí» en ¿Requiere REPSE?. No se entró al portal.")
        self.rfc, self.ruta = rfc, f"/{cliente['clienteId']}"
        return self

    def llamar(self, metodo, ruta, cuerpo=None):
        try:
            return recoger_buzon.llamar(self.base, self.clave, metodo, f"/sat/buzon/repse{ruta}", cuerpo)
        except recoger_buzon.ErrorDeRed as e:
            raise Detenido(f"{e}.") from None

    def padron(self):
        codigo, registro = self.llamar("POST", f"{self.ruta}/padron", {})
        registro = exigir_vigente(registro if codigo == 200 else None)
        self.vence = registro["fechaVencimiento"]
        return registro

    def enviar(self, datos):
        """Una falla aquí solo se avisa: no debe tapar lo que pasó en el portal. Devuelve si se guardó."""
        try:
            codigo, _ = self.llamar("POST", f"{self.ruta}/resultado", {"rfc": self.rfc, **datos})
            motivo = f"respondió {codigo}"
        except Detenido as e:
            codigo, motivo = None, f"no contestó: {e}"
        except Exception as e:
            codigo, motivo = None, f"no contestó ({type(e).__name__})."
        print("Guardado en Delgrow Flow." if codigo == 200 else f"OJO: no se guardó. Delgrow Flow {motivo}")
        return codigo == 200

    def leer_y_enviar(self, datos, visible=True):
        """Lee el portal y manda el resultado, también cuando falla."""
        try:
            leido = leer_portal(datos, visible=visible)
        except Exception as e:
            self.enviar({"error": getattr(e, "codigo", "portal")})
            raise
        if leido["periodo"] and leido["folio"]:
            guardado = self.enviar({"inicio": leido["periodo"][0], "fin": leido["periodo"][1], "folio": leido["folio"],
                                    "fechaVencimiento": self.vence})
        else:
            guardado = self.enviar({"error": "sin_periodo"})
        return leido, guardado


# ------------------------------------------------------------------------------------------------- lectura

def leer_periodo(texto):
    """(inicio, fin) en AAAA-MM-DD, o None si no está o no es un periodo real."""
    m = PERIODO.search(texto)
    try:
        inicio, fin = date.fromisoformat(m[1]), date.fromisoformat(m[2])
    except (TypeError, ValueError):
        return None
    return (m[1], m[2]) if inicio < fin else None


def periodo_calculado(vence):
    """El que muestra hoy la app (199): los tres meses completos anteriores al mes en que vence."""
    if not vence:
        return None
    d = date.fromisoformat(vence)
    mes = d.year * 12 + d.month - 1
    inicio, fin = date((mes - 3) // 12, (mes - 3) % 12 + 1, 1), date((mes - 1) // 12, (mes - 1) % 12 + 1, 1)
    return inicio.isoformat(), fin.replace(day=monthrange(fin.year, fin.month)[1]).isoformat()


def leer_portal(datos, base=PORTAL, visible=True, canal="msedge", espera_ms=ESPERA_MS):
    """Entra, lee y sale. Devuelve {"periodo", "folio", "texto", "bloqueadas"}. `base` solo cambia en las pruebas."""
    os.environ.pop("DEBUG", None)  # con DEBUG=pw:api Playwright escribe en pantalla lo que se teclea
    from playwright.sync_api import Error as ErrorNavegador, sync_playwright

    servidor = urlsplit(base).hostname
    bloqueadas = []
    puede_enviar = {"acceso": False}

    def filtrar(route):
        solicitud, url = route.request, urlsplit(route.request.url)
        propio = f"{url.scheme}://{url.netloc}" == base
        if propio and solicitud.method == "GET" and "%" not in url.path and (
                url.path in PAGINAS or url.path.startswith(ARCHIVOS_DEL_SITIO)):
            return route.continue_()
        if propio and solicitud.method == "POST" and url.path == ACCESO and puede_enviar["acceso"]:
            puede_enviar["acceso"] = False  # uno solo
            return route.continue_()
        bloqueadas.append(f"{solicitud.method} {url.hostname}{url.path}")
        return route.abort()

    def ir(pagina, ruta):
        """Abre una página y comprueba que el portal no mandó a otra."""
        respuesta = pagina.goto(base + ruta, wait_until="domcontentloaded")
        if respuesta is None or respuesta.status >= 400:
            raise Detenido(f"El portal respondió {respuesta.status if respuesta else 'sin datos'} al abrir una página.")
        return urlsplit(pagina.url).path

    with sync_playwright() as p:
        # Ni una redirección puede salir del portal: el navegador no encuentra ningún otro servidor.
        navegador = p.chromium.launch(channel=canal, headless=not visible,
                                      args=[f"--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE {servidor}"])

        def abrir(con_programas):
            contexto = navegador.new_context(service_workers="block", accept_downloads=False, locale="es-MX",
                                             java_script_enabled=con_programas)
            contexto.set_default_timeout(espera_ms)
            contexto.route("**/*", filtrar)
            return contexto, contexto.new_page()

        contexto, pagina = abrir(True)
        intento_entrar = False
        try:
            if ir(pagina, "/") != "/" or pagina.locator("#formLogin").count() != 1:
                raise Detenido("La página de acceso cambió. No se envió la e.firma.")
            if pagina.locator(HAY_CAPTCHA).count():
                raise Detenido("El portal pide un captcha. No se envió la e.firma.", "captcha")
            pagina.wait_for_function("typeof window.formLogin === 'function'")

            rfc = datos["rfc"]
            pagina.set_input_files("#formLogin input[name=archivo_clave]",
                                   {"name": f"{rfc}.key", "mimeType": "application/octet-stream", "buffer": datos["key"]})
            pagina.set_input_files("#formLogin input[name=archivo_certificado]",
                                   {"name": f"{rfc}.cer", "mimeType": "application/x-x509-ca-cert", "buffer": datos["cer"]})
            pagina.fill("#formLogin input[name=pass_clave]", datos["contrasena"])
            puede_enviar["acceso"] = intento_entrar = True
            with pagina.expect_response(lambda r: urlsplit(r.url).path == ACCESO) as espera:
                pagina.click("#formLogin button[type=submit]")
            if not espera.value.ok:
                raise Detenido(f"El portal no aceptó la entrada (respuesta {espera.value.status}). "
                               "Lee el aviso en el navegador; no lo intentes muchas veces.",
                               "portal" if espera.value.status in NO_ES_RECHAZO or espera.value.status >= 500
                               else "rechazada")

            # Con la sesión abierta no corre ningún JavaScript del portal: hay envíos que `route` no alcanza a ver.
            # El primer contexto se queda abierto: al cerrarlo, Playwright suelta la petición que estaba bloqueando.
            cookies = contexto.cookies()
            contexto, pagina = abrir(False)
            contexto.add_cookies(cookies)
            abierta = ir(pagina, REGISTRO)
            if abierta == "/":  # contestó «bien» al acceso, pero no abrió la sesión
                raise Detenido("El portal no abrió la sesión con esa e.firma.", "rechazada")
            if abierta != REGISTRO:
                raise Detenido("Entró, pero el portal no abrió la pantalla del registro.")
            texto = pagina.locator("main").first.inner_text()
            folio = FOLIO.search(texto)
            return {"periodo": leer_periodo(texto), "folio": folio[1] if folio else None, "texto": texto,
                    "bloqueadas": bloqueadas}
        except Detenido:
            if visible and intento_entrar:
                time.sleep(8)  # para leer el aviso del portal
            raise
        except ErrorNavegador as e:
            raise Detenido(f"El portal no respondió como se esperaba ({type(e).__name__}).") from None
        finally:
            if intento_entrar:
                try:
                    r = pagina.goto(base + SALIDA, wait_until="domcontentloaded")
                    cerrada = r is not None and r.ok
                except ErrorNavegador:
                    cerrada = False
                if not cerrada:
                    print("No se pudo confirmar el cierre de sesión en el portal: la sesión vence sola más tarde.")
            try:
                navegador.close()
            except ErrorNavegador:
                pass  # ya estaba cerrado: no debe tapar lo que pasó en el portal


# ------------------------------------------------------------------------------------------------ pantalla

def mostrar(padron, leido, segundos):
    def con_formato(periodo):
        return f"{periodo[0]} al {periodo[1]}" if periodo else "no disponible"

    calculado = periodo_calculado(padron.get("fechaVencimiento"))
    print("\nRESULTADO")
    print(f"  Periodo en el portal:   {con_formato(leido['periodo'])}")
    print(f"  Periodo calculado:      {con_formato(calculado)}")
    print(f"  Folio en el portal:     {leido['folio'] or 'no disponible'}")
    print(f"  Folio en el padrón:     {padron.get('folio') or 'no disponible'}")
    print(f"  Tiempo en el portal:    {segundos:.0f} s")
    if leido["bloqueadas"]:
        print("  Bloqueado por seguridad: " + ", ".join(sorted(set(leido["bloqueadas"]))))
    if not leido["periodo"]:
        print("\nNo apareció el periodo (quizá el portal lo pinta con JavaScript, que aquí está apagado). Esto dice la pantalla (datos del cliente: no lo compartas):")
        print(leido["texto"][:800])


def main(argv=None):
    p = argparse.ArgumentParser(description="Prueba: lee el periodo de renovación del REPSE de un cliente.")
    p.add_argument("rfc", nargs="?")
    p.add_argument("--lista", action="store_true", help="clientes con e.firma en esta PC")
    p.add_argument("--archivos", action="store_true", help="elegir el .cer y el .key y escribir la contraseña")
    p.add_argument("--enviar", action="store_true", help="guardar el resultado en Delgrow Flow")
    p.add_argument("--sin-ventana", action="store_true", help="como la corrida diaria, sin mostrar el navegador")
    args = p.parse_args(argv)
    if args.lista:
        for c in sorted(clientes_con_efirma(), key=lambda c: c.get("nombre", "")):
            print(f"{c['rfc']:<14} vence {c.get('efirma_vence') or '¿?':<11} {c.get('nombre', '')}")
        return 0
    if bool(args.rfc) == args.archivos:
        p.error("escribe el RFC del cliente, o usa --archivos o --lista")
    try:
        datos = pedir_efirma() if args.archivos else cargar_efirma(args.rfc.strip().upper())
        rfc = datos["rfc"]
        print("1/3 La e.firma está vigente y la contraseña abre el .key.")
        app = App().elegir(rfc) if args.enviar else None
        padron = app.padron() if app else consultar_padron(rfc)
        print("2/3 El padrón público muestra un registro vigente.")
        print(f"3/3 Se enviarán al portal del REPSE (STPS) el .cer, el .key y la contraseña de\n    {datos['nombre']} ({rfc}).")
        if input("    ¿Tienes permiso del cliente? Escribe su RFC para continuar: ").strip().upper() != rfc:
            print("Cancelado. No se entró al portal.")
            return 1
        inicio, visible = time.monotonic(), not args.sin_ventana
        leido, guardado = app.leer_y_enviar(datos, visible) if app else (leer_portal(datos, visible=visible), True)
        mostrar(padron, leido, time.monotonic() - inicio)
        return 0 if leido["periodo"] and guardado else 1
    except Detenido as e:
        print(f"\nDETENIDO: {e}")
    except (KeyboardInterrupt, EOFError):
        print("\nCancelado.")
    except Exception as e:  # solo el tipo: el texto podría citar lo escrito en el formulario
        print(f"\nDETENIDO: falla inesperada ({type(e).__name__}).")
    return 1


if __name__ == "__main__":
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    sys.exit(main())
