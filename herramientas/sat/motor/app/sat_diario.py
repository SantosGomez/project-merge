# -*- coding: utf-8 -*-
"""
DelGrow® BusinessSolutions · Monitoreo SAT diario
Descarga la Constancia de Situación Fiscal y la Opinión del cumplimiento 32-D de cada cliente
registrado, las archiva, compara contra el día anterior y genera el Excel resumen.

Uso:
  python sat_diario.py                 ejecución normal (la usa la tarea programada)
  python sat_diario.py --visible       muestra el navegador
  python sat_diario.py --solo RFC1,RFC2
  python sat_diario.py --sin-ventana   no muestra la ventana de aviso al terminar
  python sat_diario.py --pendientes    solo lo que falta de hoy (lo usan los reintentos de 10:30 y 13:30)
  python sat_diario.py --archivar      archiva los PDF descargados a mano (carpeta «Descargas manuales»)

Cada intento (un documento de un cliente) corre en un proceso aparte con tiempo máximo: si el portal
del SAT se queda sin responder, el intento se cancela y el programa sigue con lo demás.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))

import cache_portal              # noqa: E402
import comun                     # noqa: E402
import efirma                    # noqa: E402
import lectura_pdf               # noqa: E402
import organizar                 # noqa: E402
import red                       # noqa: E402
import resumen                   # noqa: E402
import rutas                     # noqa: E402
import sat_portal                # noqa: E402


PREFERENCIAS_NAVEGADOR = {
    # Descargar los PDF en lugar de abrirlos en el visor (Edge/Chrome). El visor retiene el archivo
    # y el programa no puede guardarlo.
    "plugins": {"always_open_pdf_externally": True},
    "download": {"prompt_for_download": False, "directory_upgrade": True},
}


def _abrir_navegador(p, cfg, visible, log, perfil: Path, extra_args=None):
    """Navegador con un perfil propio (configurado para descargar PDF)."""
    (perfil / "Default").mkdir(parents=True, exist_ok=True)
    (perfil / "Default" / "Preferences").write_text(json.dumps(PREFERENCIAS_NAVEGADOR), encoding="utf-8")
    kw = dict(headless=not visible, accept_downloads=True, locale="es-MX", timezone_id="America/Matamoros",
              viewport={"width": 1366, "height": 900},
              args=["--disable-blink-features=AutomationControlled", *(extra_args or [])])
    canal = (cfg.get("navegador") or "").strip()
    ctx = None
    if canal and canal != "chromium":
        try:
            ctx = p.chromium.launch_persistent_context(str(perfil), channel=canal, **kw)
        except Exception as e:
            log.warning(f"No se pudo abrir {canal} ({str(e).splitlines()[0]}); se usa Chromium.")
    if ctx is None:
        ctx = p.chromium.launch_persistent_context(str(perfil), **kw)
    ctx.set_default_timeout(45000)
    if not visible:      # que el portal no vea "Headless" en el agente de usuario
        try:
            ua = ctx.pages[0].evaluate("navigator.userAgent") if ctx.pages else ""
            if "Headless" in ua:
                ctx.set_extra_http_headers({"User-Agent": ua.replace("HeadlessChrome", "Chrome").replace("Headless", "")})
        except Exception:
            pass
    return ctx


def _lanzar(p, cfg, visible, log):
    opciones = dict(headless=not visible, args=["--disable-blink-features=AutomationControlled"])
    canal = (cfg.get("navegador") or "").strip()
    if canal and canal != "chromium":
        try:
            return p.chromium.launch(channel=canal, **opciones)
        except Exception as e:
            log.warning(f"No se pudo abrir {canal} ({str(e).splitlines()[0]}); se usa Chromium.")
    return p.chromium.launch(**opciones)


def _contexto(browser, ua):
    kw = dict(accept_downloads=True, locale="es-MX", timezone_id="America/Matamoros",
              viewport={"width": 1366, "height": 900})
    if ua:
        kw["user_agent"] = ua
    ctx = browser.new_context(**kw)
    ctx.set_default_timeout(45000)
    return ctx


def _ua_normal(browser):
    """Quita la palabra 'Headless' del agente de usuario para que el portal no lo trate distinto."""
    try:
        ctx = browser.new_context()
        ua = ctx.new_page().evaluate("navigator.userAgent")
        ctx.close()
        return ua.replace("HeadlessChrome", "Chrome").replace("Headless", "")
    except Exception:
        return None


def carpeta_cliente(salida: Path, cli: dict) -> Path:
    return rutas.Rutas(salida).cliente(cli)


def _huella_de(ruta: Path, tipo: str) -> str:
    try:
        t, txt = lectura_pdf.identificar(ruta.read_bytes())
        return lectura_pdf.huella(tipo, txt) if t == tipo else ""
    except Exception:
        return ""


def guardar_pdf(salida: Path, cli: dict, tipo: str, pdf: bytes, fecha: datetime, vigente: bool = True,
                txt: str = None, siempre: bool = False):
    """Guarda el PDF (v2.0). La copia VIGENTE se actualiza siempre; el PDF fechado solo si es la primera
    descarga, si cambió el contenido (régimen, obligaciones, domicilio, estatus o sentido) o si es el
    primero del mes. Regresa (ruta, motivo): ruta del PDF fechado, o de la vigente si no hizo falta; y
    el motivo por el que se guardó fechado ('' si no se guardó: entonces la ruta es el último PDF
    fechado con el mismo contenido)."""
    R = rutas.Rutas(salida)
    rfc = cli["rfc"].upper()
    if txt is None:
        try:
            txt = lectura_pdf.identificar(pdf)[1]
        except Exception:
            txt = ""
    h = lectura_pdf.huella(tipo, txt) if txt else ""
    huellas = rutas.leer_json(R.huellas)
    previa = (huellas.get(rfc, {}).get(tipo) or {}).get("huella", "")
    vig = R.vigente(cli, tipo)
    if not previa and vig.exists():
        previa = _huella_de(vig, tipo)
    if siempre or not vigente:
        motivo = "descarga manual"
    elif not previa:
        motivo = "primera descarga"
    elif not h:
        motivo = "no se pudo comparar el contenido"
    elif h != previa:
        motivo = "cambió el contenido"
    elif not R.hay_del_mes(cli, tipo, fecha):
        motivo = "primera del mes"
    else:
        motivo = ""
    anterior = (huellas.get(rfc, {}).get(tipo) or {}).get("ultimo_fechado", "")
    destino = Path(anterior) if anterior and Path(anterior).exists() else vig    # mismo contenido
    if motivo:
        destino = R.pdf_fechado(cli, tipo, fecha)
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_bytes(pdf)
    if not vigente:
        return destino, motivo
    tmp = vig.with_suffix(".tmp")
    try:
        tmp.write_bytes(pdf)
        os.replace(tmp, vig)
    except PermissionError:      # la vigente está abierta en el visor: se queda la anterior
        try:
            tmp.unlink()
        except OSError:
            pass
    if h:
        huellas.setdefault(rfc, {})[tipo] = {"huella": h, "fecha": fecha.strftime("%d/%m/%Y %H:%M"),
                                             "ultimo_fechado": str(destino) if motivo else
                                             (huellas.get(rfc, {}).get(tipo) or {}).get("ultimo_fechado", "")}
        rutas.escribir_json(R.huellas, huellas)
    if fecha.date() == datetime.now().date():
        reg = rutas.leer_json(R.registro_dia(fecha))
        reg.setdefault(rfc, {})[tipo] = str(vig)
        rutas.escribir_json(R.registro_dia(fecha), reg)
    return destino, motivo


def ya_obtenido_hoy(salida: Path, cli: dict, tipo: str, fecha: datetime):
    """Si el documento de hoy ya se obtuvo (en esta u otra corrida), lo reutiliza: no vuelve a entrar al SAT."""
    R = rutas.Rutas(salida)
    ruta = (rutas.leer_json(R.registro_dia(fecha)).get(cli["rfc"].upper()) or {}).get(tipo)
    if not ruta or not Path(ruta).exists():
        return None
    try:
        t, txt = lectura_pdf.identificar(Path(ruta).read_bytes())
    except Exception:
        return None
    if t != tipo:
        return None
    datos = lectura_pdf.leer_csf(txt) if tipo == "CSF" else lectura_pdf.leer_32d(txt)
    return {"ok": True, "archivo": str(ruta), "datos": datos, "previo": True}


def ejecutar_intento(cli, credencial, tipo, n, cfg, log, salida, fecha, visible) -> dict:
    """Un intento de descarga (se ejecuta dentro del proceso hijo)."""
    from playwright.sync_api import sync_playwright
    funcion = sat_portal.obtener_csf if tipo == "CSF" else sat_portal.obtener_32d
    carpeta_diag = rutas.Rutas(salida).diagnostico(fecha)
    # Perfil fijo: conserva lo que el navegador aprende del portal (HTTP/3, DNS, HSTS), como el de una persona.
    persistente = bool(cfg.get("perfil_persistente", True))
    perfil = comun.datos_locales() / "perfil_navegador" if persistente else Path(tempfile.mkdtemp(prefix="dgsat_"))
    extra = []
    with sync_playwright() as p:
        try:
            ctx = _abrir_navegador(p, cfg, visible, log, perfil, extra)
        except Exception as e:
            if not persistente:
                raise
            log.warning(f"   No se pudo usar el perfil fijo ({str(e).splitlines()[0][:80]}); se usa uno temporal.")
            persistente, perfil = False, Path(tempfile.mkdtemp(prefix="dgsat_"))
            ctx = _abrir_navegador(p, cfg, visible, log, perfil, extra)
        if persistente:
            try:
                ctx.clear_cookies()       # que no quede la sesión del cliente anterior
            except Exception:
                pass
        # v1.8: los archivos fijos de las páginas de acceso salen del disco (el SAT limita las solicitudes)
        copia = None
        if cfg.get("copia_local_acceso", True):
            try:
                copia = cache_portal.CachePortal(comun.datos_locales() / "copia_acceso_sat", log=log,
                                                 hosts=cfg.get("hosts_copia_local") or cache_portal.HOSTS_DEFECTO)
                copia.instalar(ctx)
            except Exception as e:
                copia = None
                log.warning(f"   No se pudo usar la copia local del acceso ({e.__class__.__name__}).")
        diag = (lambda etapa: sat_portal.guardar_diagnostico(
            ctx, carpeta_diag, f"{cli['rfc']}_{tipo}_intento{n}_{etapa}", log))
        try:
            if tipo == "32D" and copia is not None:
                try:
                    sonda = urlsplit(_sonda_acceso(cfg))
                    cache_portal.precargar_en_navegador(ctx, copia, f"{sonda.scheme}://{sonda.netloc}", log,
                                                        pausa=float(cfg.get("pausa_copia_local_seg", 3)))
                except cache_portal.SinRespuesta as e:
                    raise sat_portal.ErrorPortal(f"El servidor de acceso del SAT dejó de contestar mientras se "
                                                 f"armaba la copia local ({e}).")
            pdf, txt = funcion(ctx, cli, credencial, cfg, log, diag=diag)
            archivo, motivo = guardar_pdf(salida, cli, tipo, pdf, fecha, txt=txt)
            datos = lectura_pdf.leer_csf(txt) if tipo == "CSF" else lectura_pdf.leer_32d(txt)
            if motivo:
                log.info(f"  {tipo}: OK → {archivo.name} ({motivo})")
            else:
                log.info(f"  {tipo}: OK → sin cambios (igual a {archivo.name}); se actualizó la vigente")
            return {"ok": True, "archivo": str(archivo), "datos": datos, "guardado": motivo}
        except sat_portal.ErrorAcceso as e:
            log.error(f"  {tipo}: {e}")
            sat_portal.guardar_diagnostico(ctx, carpeta_diag, f"{cli['rfc']}_{tipo}_intento{n}", log)
            return {"ok": False, "error": str(e), "acceso": True}
        except sat_portal.ErrorPortal as e:
            log.error(f"  {tipo}: {e}")
            sat_portal.guardar_diagnostico(ctx, carpeta_diag, f"{cli['rfc']}_{tipo}_intento{n}", log)
            return {"ok": False, "error": str(e), "portal": True}
        except Exception as e:
            breve = (str(e).strip().splitlines() or [e.__class__.__name__])[0][:300]
            log.error(f"  {tipo}: {breve}")
            log.debug(traceback.format_exc())
            sat_portal.guardar_diagnostico(ctx, carpeta_diag, f"{cli['rfc']}_{tipo}_intento{n}", log)
            return {"ok": False, "error": breve, "portal": sat_portal.es_error_de_portal(breve)}
        finally:
            if copia and (copia.servidos or copia.descargados):
                log.info(f"   ({copia.resumen()})")
            try:
                ctx.close()
            except Exception:
                pass
            if not persistente:
                shutil.rmtree(perfil, ignore_errors=True)


def _matar_arbol(proc):
    """Cierra el proceso hijo y su navegador."""
    try:
        if os.name == "nt":
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True, timeout=30)
        else:
            import signal
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass
    try:
        proc.wait(timeout=15)
    except Exception:
        pass


def _intento_en_proceso(cli, tipo, n, fecha, visible, limite, log) -> dict:
    with tempfile.TemporaryDirectory() as td:
        res_path = Path(td) / "resultado.json"
        cmd = [sys.executable, str(Path(__file__).resolve()), "--trabajo", cli["rfc"], "--tipo", tipo,
               "--intento", str(n), "--fecha", fecha.isoformat(), "--resultado", str(res_path)]
        if visible:
            cmd.append("--visible")
        kw = {} if os.name == "nt" else {"start_new_session": True}
        proc = subprocess.Popen(cmd, **kw)
        try:
            proc.wait(timeout=limite)
        except subprocess.TimeoutExpired:
            _matar_arbol(proc)
            msg = f"El SAT no respondió en {limite // 60} min; se canceló el intento."
            log.error(f"  {tipo}: {msg}")
            return {"ok": False, "error": msg, "portal": True}
        if res_path.exists():
            with open(res_path, encoding="utf-8") as f:
                return json.load(f)
        return {"ok": False, "error": f"El intento terminó sin resultado (código {proc.returncode})."}


# Estado de la 32-D durante una corrida. "caido" se reinicia en cada vuelta; el bloqueo dura lo que diga el SAT.
PORTAL = {"caido": False, "seguidas": 0, "pruebas": 0, "bloqueo_hasta": 0.0, "ultimo_32d": 0.0,
          "copia_revisada": False}
MSG_PORTAL_CAIDO = "El portal de la Opinión 32-D del SAT no responde; se reintentará más tarde."
MSG_LIMITE_SAT = ("El servidor de acceso del SAT dejó de contestar a esta conexión (limita las entradas "
                  "seguidas); se reintentará más tarde.")


def _sonda_acceso(cfg) -> str:
    return cfg["urls"].get("sonda_acceso_32d") or \
        "https://loginda.siat.sat.gob.mx/nidp/gobmx/assets/scripts/respond.min.js"


def anotar_red(cfg, log, salida, fecha, motivo):
    """Prueba el portal de la 32-D y su servidor de acceso (loginda); lo deja en la bitácora y en
    _Sistema\\Diagnóstico\\AAAAMMDD\\red_32d.txt (máx. 3 por vuelta). Regresa True/False: ¿contesta el servidor de acceso?"""
    if PORTAL["pruebas"] >= 3:
        return None
    PORTAL["pruebas"] += 1
    try:
        r = red.probar(cfg["urls"]["opinion_32d"])
        ok, dato = red.responde(_sonda_acceso(cfg))
    except Exception as e:
        log.warning(f"   No se pudo probar la red ({e.__class__.__name__}).")
        return None
    texto = f"{r['texto']} · acceso {urlsplit(_sonda_acceso(cfg)).hostname}: {'ok ' + dato if ok else dato.upper()}"
    log.info(f"   Red ({motivo}): {texto}")
    try:
        d = rutas.Rutas(salida).diagnostico(fecha)
        d.mkdir(parents=True, exist_ok=True)
        with open(d / "red_32d.txt", "a", encoding="utf-8") as f:
            f.write(f"{datetime.now():%d/%m/%Y %H:%M:%S} · {motivo} · {texto}\n")
    except Exception:
        pass
    return ok


def marcar_bloqueo(cfg, log, porque):
    minutos = int(cfg.get("espera_bloqueo_min", 8))
    PORTAL["bloqueo_hasta"] = time.time() + minutos * 60
    hasta = datetime.fromtimestamp(PORTAL["bloqueo_hasta"])
    log.warning(f"  32D: {porque} El SAT limita las entradas seguidas desde una misma conexión; no se insiste "
                f"hasta las {hasta:%H:%M} (insistir alarga el bloqueo).")


def acceso_disponible(cfg, log) -> bool:
    """¿Contesta el servidor de acceso (loginda)? Prueba ligera: un archivo pequeño."""
    ok, dato = red.responde(_sonda_acceso(cfg))
    if not ok:
        marcar_bloqueo(cfg, log, f"el servidor de acceso no contesta ({dato}).")
    return ok


def esperar_portal(cfg, log) -> bool:
    """Antes de abrir el navegador: ¿contesta el servidor de la 32-D? Si no, espera un poco y vuelve a probar."""
    url = cfg["urls"]["opinion_32d"]
    limite = time.time() + int(cfg.get("espera_portal_seg", 120))
    avisado = False
    while True:
        if red.disponible(url):
            return True
        if time.time() >= limite:
            return False
        if not avisado:
            log.warning("   El portal de la 32-D no contesta; se espera antes de intentar.")
            avisado = True
        time.sleep(30)


def _antes_de_32d(cfg, log, salida, fecha):
    """Regresa None si se puede entrar, o el motivo para no hacerlo en esta vuelta."""
    if time.time() < PORTAL["bloqueo_hasta"]:
        log.info(f"  32D: el SAT está limitando la conexión (pausa hasta las "
                 f"{datetime.fromtimestamp(PORTAL['bloqueo_hasta']):%H:%M}); se deja para después.")
        return MSG_LIMITE_SAT
    if PORTAL["caido"]:
        log.info("  32D: el portal sigue sin responder en esta vuelta; se deja para después.")
        return MSG_PORTAL_CAIDO
    if not esperar_portal(cfg, log):
        anotar_red(cfg, log, salida, fecha, "antes del intento")
        return MSG_PORTAL_CAIDO
    if not acceso_disponible(cfg, log):
        return MSG_LIMITE_SAT
    # Separación entre entradas: el servidor de acceso cuenta las solicitudes por minuto
    falta = PORTAL["ultimo_32d"] + int(cfg.get("pausa_entre_32d_seg", 40)) - time.time()
    if falta > 0:
        time.sleep(falta)
    PORTAL["ultimo_32d"] = time.time()
    return None


def procesar_documento(cli, tipo, cfg, log, fecha, visible):
    intentos = 1 + int(cfg.get("reintentos", 2))
    limite = int(cfg.get("limite_intento_seg", 300))
    if cli.get("metodo") == "ciec":
        limite += int(cfg.get("espera_captcha_seg", 300))
    salida = comun.carpeta_salida(cfg)
    ultimo, de_portal = "", False
    for n in range(1, intentos + 1):
        if tipo == "32D":
            motivo = _antes_de_32d(cfg, log, salida, fecha)
            if motivo:
                if n == 1:
                    return {"ok": False, "error": motivo, "portal": True}
                ultimo, de_portal = motivo, True
                break
        log.info(f"  {tipo}: intento {n} de {intentos}")
        r = _intento_en_proceso(cli, tipo, n, fecha, visible, limite, log)
        if r.get("ok"):
            if tipo == "32D":
                PORTAL["seguidas"] = 0
            return r
        ultimo = r.get("error", "")
        de_portal = bool(r.get("portal")) or sat_portal.es_error_de_portal(ultimo)
        # La e.firma se valida en el propio navegador (no hay bloqueo del SAT por reintentar);
        # se intenta una vez más por si fue un tema de tiempos de carga y luego se detiene.
        if (r.get("acceso") and "rechaz" in ultimo.lower() and n >= 2) or "captcha" in ultimo.lower():
            break
        if de_portal and tipo == "32D":
            # Reintentar en seguida es justo lo que dispara (y alarga) el límite del SAT: se hace una
            # pausa y se sigue con los demás; lo pendiente se retoma al terminar la pausa.
            anotar_red(cfg, log, salida, fecha, "después de una falla del portal")
            marcar_bloqueo(cfg, log, "falló la entrada a la Opinión.")
            break
        # Si la falla es del portal, no se insiste en seguida: se le da tiempo de recuperarse.
        if n < intentos:
            time.sleep((30 * n) if de_portal else (5 * n))
    if tipo == "32D" and de_portal:
        PORTAL["seguidas"] += 1
        if PORTAL["seguidas"] >= 2 and not PORTAL["caido"]:
            PORTAL["caido"] = True
            log.warning("  32D: el portal falló con dos clientes seguidos; las demás opiniones se dejan para "
                        "la siguiente vuelta (no se insiste para no saturar el portal).")
    return {"ok": False, "error": ultimo, "portal": de_portal}


def trabajo_hijo(args) -> int:
    """Proceso hijo: un documento, un intento. Deja el resultado en un archivo JSON."""
    cfg = comun.cargar_config()
    salida = comun.carpeta_salida(cfg)
    log = comun.configurar_bitacora(cfg)
    cli = next((c for c in comun.cargar_clientes() if c["rfc"].upper() == args.trabajo.upper()), None)
    resultado = {"ok": False, "error": "Cliente no encontrado en el registro."}
    if cli:
        servicio = comun.SERVICIO_CIEC if cli.get("metodo") == "ciec" else comun.SERVICIO_EFIRMA
        credencial = comun.leer_contrasena(servicio, cli["rfc"])
        if not credencial:
            resultado = {"ok": False, "error": "No hay contraseña guardada en el Administrador de credenciales."}
        else:
            resultado = ejecutar_intento(cli, credencial, args.tipo, args.intento, cfg, log, salida,
                                         datetime.fromisoformat(args.fecha), args.visible)
    with open(args.resultado, "w", encoding="utf-8") as f:
        json.dump(resultado, f, ensure_ascii=False)
    return 0


LEEME_ENTRADA = """Deja aquí los PDF de Constancia de Situación Fiscal u Opinión del cumplimiento 32-D que descargues
a mano del portal del SAT (con el nombre que sea).

El programa los identifica (tipo y RFC) y los guarda en la carpeta del cliente:
  Clientes\\RFC - Nombre\\Constancia de Situación Fiscal\\AAAA\\MM Mes\\CSF RFC DD-MM-AAAA.pdf
  Clientes\\RFC - Nombre\\Opinión 32-D\\AAAA\\MM Mes\\32D RFC DD-MM-AAAA.pdf
Si es más reciente que la vigente, también actualiza «CSF VIGENTE - RFC.pdf» / «32D VIGENTE - RFC.pdf».
El original se mueve a la subcarpeta «archivados».

Se procesan solos en cada corrida (7:00, 10:30 y 13:30) o al momento con el botón «Descargas manuales»
del panel (o 5_archivar_descargas_manuales.bat).
"""


def archivar_entrada(salida: Path, clientes: list, log) -> set:
    """Archiva los PDF descargados a mano que el usuario deja en SAT Diario\\Descargas manuales."""
    R = rutas.Rutas(salida)
    ent = R.entrada
    ent.mkdir(parents=True, exist_ok=True)
    leeme = ent / "LEEME.txt"
    if not leeme.exists() or "Clientes" not in leeme.read_text(encoding="utf-8", errors="ignore"):
        leeme.write_text(LEEME_ENTRADA, encoding="utf-8")
    hechos = set()
    for f in sorted(p for p in ent.iterdir() if p.is_file() and p.suffix.lower() == ".pdf"):
        try:
            data = f.read_bytes()
            tipo, txt = lectura_pdf.identificar(data)
        except Exception:
            tipo, txt = None, ""
        if not tipo:
            log.warning(f"Descargas manuales: {f.name} no parece Constancia ni Opinión 32-D; se deja ahí.")
            continue
        datos = lectura_pdf.leer_csf(txt) if tipo == "CSF" else lectura_pdf.leer_32d(txt)
        rfc = (datos.get("rfc") or "").upper()
        cli = next((c for c in clientes if c["rfc"].upper() == rfc), None) or \
            next((c for c in clientes if c["rfc"].upper() in txt.upper()), None)
        if not cli:
            log.warning(f"Descargas manuales: {f.name} es de un RFC que no está registrado "
                        f"({rfc or 'no se leyó'}); se deja ahí.")
            continue
        fecha_doc = datetime.fromtimestamp(f.stat().st_mtime)
        vig = R.vigente(cli, tipo)
        es_reciente = not vig.exists() or vig.stat().st_mtime <= f.stat().st_mtime
        destino, _ = guardar_pdf(salida, cli, tipo, data, fecha_doc, vigente=es_reciente, txt=txt, siempre=True)
        arch = ent / "archivados"
        arch.mkdir(exist_ok=True)
        nuevo = arch / f"{fecha_doc:%Y%m%d_%H%M%S}_{f.name}"
        try:
            shutil.move(str(f), str(nuevo))
        except Exception:
            pass
        log.info(f"Descargas manuales: {f.name} → {destino.name} ({cli['rfc']}, "
                 f"{'Constancia' if tipo == 'CSF' else 'Opinión 32-D'})")
        hechos.add(cli["rfc"].upper())
    return hechos


def procesar_cliente(cli, cfg, log, fecha, visible, solo_pendientes=False, sin_portal=False):
    rfc = cli["rfc"]
    res = {"rfc": rfc, "nombre": cli.get("nombre", ""), "metodo": cli.get("metodo", "efirma"),
           "fecha": fecha.strftime("%d/%m/%Y %H:%M"), "alertas": [], "errores": []}
    metodo = res["metodo"]

    # Credenciales y vigencia de la e.firma (no aplica si solo se archivan descargas manuales)
    if not sin_portal:
        if metodo == "efirma":
            try:
                info = efirma.leer_certificado(Path(cli["cer"]).read_bytes())
                fin = info["vigencia_fin"].astimezone()
                res["efirma_vence"] = fin.strftime("%d/%m/%Y")
                res["efirma_dias"] = info["dias_para_vencer"]
                if not info["vigente"]:
                    res["errores"].append(f"La e.firma venció el {res['efirma_vence']}. Renuévala y vuelve a registrarla.")
                    res["alertas"].append("e.firma vencida")
                    return res
                if info["dias_para_vencer"] <= int(cfg.get("dias_aviso_vencimiento_efirma", 30)):
                    res["alertas"].append(f"La e.firma vence el {res['efirma_vence']} ({info['dias_para_vencer']} días)")
            except FileNotFoundError:
                res["errores"].append("No se encontró el archivo .cer/.key en el resguardo. Vuelve a registrar al cliente.")
                return res
            servicio = comun.SERVICIO_EFIRMA
        else:
            servicio = comun.SERVICIO_CIEC
        if not comun.leer_contrasena(servicio, rfc):
            res["errores"].append("No hay contraseña guardada en el Administrador de credenciales. Vuelve a registrar al cliente.")
            return res

    # e.firma puede ir con el navegador oculto; CIEC siempre visible (captcha)
    ver = visible or metodo == "ciec"
    salida = comun.carpeta_salida(cfg)
    for tipo, campo in (("CSF", "csf"), ("32D", "opinion")):
        r = ya_obtenido_hoy(salida, cli, tipo, fecha) if solo_pendientes else None
        if r:
            log.info(f"  {tipo}: ya se obtuvo hoy; se conserva ({Path(r['archivo']).name})")
        elif sin_portal:
            r = {"ok": False, "error": "No se consultó el portal (solo se archivaron descargas manuales)."}
        else:
            r = procesar_documento(cli, tipo, cfg, log, fecha, ver)
        res[campo] = r
        if not r["ok"]:
            res["errores"].append(f"{'Constancia' if tipo == 'CSF' else 'Opinión 32-D'}: {r['error']}")
            if "rechaz" in (r.get("error") or "").lower() and \
                    "revisa la e.firma" not in " ".join(res["errores"]).lower():
                res["errores"].append("Si se repite, revisa la e.firma/contraseña registrada de este cliente.")

    # Validaciones de contenido
    if (res.get("csf") or {}).get("ok"):
        d = res["csf"]["datos"]
        if d.get("nombre") and " " in d["nombre"].strip():     # el PDF a veces trae el nombre sin espacios
            res["nombre"] = d["nombre"]
        if d.get("estatus") and d["estatus"] not in ("ACTIVO", "REACTIVADO"):
            res["alertas"].append(f"Estatus en el padrón: {d['estatus']}")
    if (res.get("opinion") or {}).get("ok"):
        s = res["opinion"]["datos"].get("sentido")
        if s == "NEGATIVO":
            motivo = res["opinion"]["datos"].get("motivos")
            res["alertas"].append("Opinión 32-D NEGATIVA" + (f": {motivo[:200]}" if motivo else ""))
        elif not s:
            res["alertas"].append("No se pudo leer el sentido de la Opinión 32-D (revisa el PDF)")
    return res


# corrida en curso (el panel la muestra y evita entrar dos veces al SAT)
candado_activo, tomar_candado, latido, soltar_candado = (rutas.candado_activo, rutas.tomar_candado,
                                                         rutas.latido, rutas.soltar_candado)


def main(argv=None):
    ap = argparse.ArgumentParser(description="DelGrow · descarga diaria de CSF y Opinión 32-D")
    ap.add_argument("--visible", action="store_true", help="mostrar el navegador")
    ap.add_argument("--solo", default="", help="RFC(s) separados por coma")
    ap.add_argument("--sin-ventana", action="store_true", help="no mostrar ventana de aviso al terminar")
    ap.add_argument("--pendientes", action="store_true",
                    help="solo lo que no se obtuvo hoy (lo ya descargado se conserva)")
    ap.add_argument("--sin-segunda-vuelta", action="store_true", help="no reintentar al final lo que falló")
    ap.add_argument("--archivar", action="store_true", help="solo archivar los PDF de «Descargas manuales» (sin entrar al SAT)")
    ap.add_argument("--sin-portal", action="store_true", help=argparse.SUPPRESS)
    ap.add_argument("--trabajo", help=argparse.SUPPRESS)
    ap.add_argument("--tipo", help=argparse.SUPPRESS)
    ap.add_argument("--intento", type=int, default=1, help=argparse.SUPPRESS)
    ap.add_argument("--fecha", help=argparse.SUPPRESS)
    ap.add_argument("--resultado", help=argparse.SUPPRESS)
    args = ap.parse_args(argv)
    if args.trabajo:
        return trabajo_hijo(args)

    cfg = comun.cargar_config()
    salida = comun.carpeta_salida(cfg)
    R = rutas.Rutas(salida)
    activo = candado_activo(R)
    acomodo = [] if activo else organizar.migrar(salida)   # v2.0: una sola vez (y lo que haya quedado)
    log = comun.configurar_bitacora(cfg)
    fecha = datetime.now()
    visible = args.visible or bool(cfg.get("mostrar_navegador"))
    log.info("=" * 70)
    for m in acomodo:
        log.info(m)
    if activo:
        log.warning(f"Ya hay una corrida en curso (desde las {activo.get('inicio', '¿?')[11:16]}, "
                    f"{activo.get('modo', '')}); esta se omite para no entrar dos veces al SAT.")
        print("Ya hay una corrida en curso; se omite esta.")
        return 3
    modo = "archivar" if args.archivar else ("reintento" if args.pendientes else "completa")
    tomar_candado(R, modo)
    try:
        return _corrida(args, cfg, salida, log, fecha, visible, R)
    finally:
        soltar_candado(R)


def _corrida(args, cfg, salida, log, fecha, visible, R):
    # Archivar no entra al SAT: guarda lo que alguien dejó a mano aunque el cliente tenga la descarga en «No».
    clientes = [c for c in comun.cargar_clientes() if c.get("activo", True)] if args.archivar else comun.clientes_por_descargar()
    if args.solo:
        solo = {x.strip().upper() for x in args.solo.split(",") if x.strip()}
        clientes = [c for c in clientes if c["rfc"].upper() in solo]
    nuevos = archivar_entrada(salida, [c for c in comun.cargar_clientes()], log)
    if args.archivar:
        if not nuevos:
            log.info("Archivar descargas manuales: no había PDF nuevos.")
            print("No había PDF nuevos en la carpeta «Descargas manuales».")
            return 0
        clientes = [c for c in clientes if c["rfc"].upper() in nuevos]
        args.pendientes = args.sin_segunda_vuelta = args.sin_portal = True
    log.info(f"DelGrow · Monitoreo SAT · {fecha:%d/%m/%Y %H:%M} · {len(clientes)} cliente(s)")
    if not clientes:
        log.warning("No hay clientes registrados/activos. Usa 2_registrar_clientes.bat")
        if not args.sin_ventana:
            comun.ventana_aviso("DelGrow · Monitoreo SAT", "No hay clientes registrados. Ejecuta 2_registrar_clientes.bat")
        return 2

    if args.pendientes:
        log.info("Modo: solo lo que falta de hoy (lo ya descargado se conserva).")
    estado = resumen.cargar_estado(salida)
    resultados = {}

    def _procesar(cli, solo_pendientes):
        log.info(f"» {cli['rfc']}  {cli.get('nombre', '')}")
        latido(R, cliente=cli["rfc"], avance=f"{clientes.index(cli) + 1}/{len(clientes)}")
        try:
            return procesar_cliente(cli, cfg, log, fecha, visible, solo_pendientes=solo_pendientes,
                                    sin_portal=args.sin_portal)
        except Exception as e:
            breve = (str(e).strip().splitlines() or [e.__class__.__name__])[0][:300]
            log.error(f"  Error inesperado: {breve}")
            log.debug(traceback.format_exc())
            return {"rfc": cli["rfc"], "nombre": cli.get("nombre", ""), "metodo": cli.get("metodo"),
                    "fecha": fecha.strftime("%d/%m/%Y %H:%M"), "alertas": [], "errores": [breve]}

    PORTAL.update(caido=False, seguidas=0, pruebas=0, bloqueo_hasta=0.0, ultimo_32d=0.0, copia_revisada=False)
    if not args.sin_portal:
        if anotar_red(cfg, log, salida, fecha, "al iniciar") is False:
            marcar_bloqueo(cfg, log, "al iniciar, el servidor de acceso no contesta.")
    for cli in clientes:
        resultados[cli["rfc"]] = _procesar(cli, args.pendientes)
        resumen.anexar_historial(salida, [resultados[cli["rfc"]]])
        log.info(f"  Guardado en historial: {cli['rfc']}")

    # Segunda vuelta: lo que falló por el portal (no por e.firma vencida o sin contraseña)
    def _reintentable(r):
        return any(r.get(k) and not r[k].get("ok") for k in ("csf", "opinion"))
    pendientes = [c for c in clientes if _reintentable(resultados[c["rfc"]])]
    if pendientes and cfg.get("segunda_vuelta", True) and (not args.sin_segunda_vuelta or PORTAL["bloqueo_hasta"]) \
            and not args.sin_portal:
        pausa = int(cfg.get("pausa_segunda_vuelta_min", 10)) * 60
        if PORTAL["bloqueo_hasta"]:       # que la segunda vuelta empiece cuando el SAT ya acepte entradas
            pausa = min(max(pausa, PORTAL["bloqueo_hasta"] - time.time() + 60), 40 * 60)
        reanuda = datetime.fromtimestamp(time.time() + pausa)
        log.info("-" * 70)
        log.info(f"Segunda vuelta para {len(pendientes)} cliente(s) a las {reanuda:%H:%M} "
                 f"(solo lo que faltó): {', '.join(c['rfc'] for c in pendientes)}")
        fin = time.time() + pausa
        while time.time() < fin:          # el panel ve que la corrida sigue viva
            latido(R, cliente="", avance=f"segunda vuelta a las {reanuda:%H:%M}")
            time.sleep(min(60, max(0, fin - time.time())))
        PORTAL.update(caido=False, seguidas=0, pruebas=1)
        for cli in pendientes:
            resultados[cli["rfc"]] = _procesar(cli, True)

    hoy = fecha.strftime("%Y%m%d")
    lista = []
    for cli in clientes:
        res = resultados[cli["rfc"]]
        previo = estado.get(res["rfc"], {})
        cambios = resumen.comparar(res, previo)
        dia = previo.get("cambios_dia") or {}
        if dia.get("fecha") == hoy:        # conservar los cambios detectados en otra corrida de hoy
            cambios = dia.get("lista", []) + [c for c in cambios if c not in dia.get("lista", [])]
        res["alertas"] = cambios + res["alertas"]
        if res["errores"]:
            res["alertas"].append("No se completó la descarga (ver detalle de errores)")
        resumen.actualizar_estado(estado, res)
        estado[res["rfc"]]["cambios_dia"] = {"fecha": hoy, "lista": cambios}
        lista.append(res)
    resultados = lista

    resumen.guardar_estado(salida, estado)
    resumen.anexar_historial(salida, resultados)
    excel = resumen.generar_excel(salida, resultados, cfg, fecha)
    log.info(f"Resumen: {excel}")

    con_alerta = [r for r in resultados if r["alertas"]]
    if args.pendientes:     # en los reintentos, la ventana solo sale si hay alertas reales (no por descargas pendientes)
        aviso = [r for r in con_alerta if any(not a.startswith("No se completó la descarga") for a in r["alertas"])]
    else:
        aviso = con_alerta
    ok_total = sum(1 for r in resultados if not r["errores"])
    log.info(f"Terminado: {ok_total}/{len(resultados)} sin errores · {len(con_alerta)} con alertas")
    if aviso and not args.sin_ventana and cfg.get("mostrar_ventana_al_terminar", True):
        lineas = []
        for r in aviso[:12]:
            lineas.append(f"{r['rfc']}  {r.get('nombre', '')[:35]}")
            lineas += [f"   • {a[:150]}" for a in r["alertas"][:4]]
        if len(aviso) > 12:
            lineas.append(f"… y {len(aviso) - 12} más (ver Excel)")
        comun.ventana_aviso("DelGrow · Monitoreo SAT — ALERTAS",
                            f"Ejecución del {fecha:%d/%m/%Y %H:%M}\n\n" + "\n".join(lineas) +
                            f"\n\nResumen: {excel.name}")
        if cfg.get("abrir_resumen_si_hay_alertas", True):
            try:
                os.startfile(str(excel))          # solo Windows
            except Exception:
                pass
    return 0 if ok_total == len(resultados) else 1


if __name__ == "__main__":
    sys.exit(main())
