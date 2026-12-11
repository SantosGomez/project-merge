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
"""
import argparse
import shutil
import sys
import time
import traceback
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import comun                     # noqa: E402
import efirma                    # noqa: E402
import lectura_pdf               # noqa: E402
import resumen                   # noqa: E402
import sat_portal                # noqa: E402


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
    nombre = comun.limpiar_nombre_archivo(cli.get("nombre", ""), 50)
    d = salida / (f"{cli['rfc']} - {nombre}" if nombre else cli["rfc"])
    d.mkdir(parents=True, exist_ok=True)
    return d


def guardar_pdf(salida: Path, cli: dict, tipo: str, pdf: bytes, fecha: datetime) -> Path:
    base = carpeta_cliente(salida, cli)
    d = base / f"{fecha:%Y}" / f"{fecha:%m}"
    d.mkdir(parents=True, exist_ok=True)
    destino = d / f"{cli['rfc']}_{tipo}_{fecha:%Y%m%d}.pdf"
    destino.write_bytes(pdf)
    try:   # copia "vigente" para enviarla rápido
        shutil.copyfile(destino, base / f"{cli['rfc']}_{tipo}_VIGENTE.pdf")
    except PermissionError:
        pass
    return destino


def procesar_documento(browser, ua, cli, credencial, tipo, cfg, log, salida, fecha):
    funcion = sat_portal.obtener_csf if tipo == "CSF" else sat_portal.obtener_32d
    intentos = 1 + int(cfg.get("reintentos", 2))
    ultimo = ""
    for n in range(1, intentos + 1):
        ctx = _contexto(browser, ua)
        carpeta_diag = salida / "_Diagnostico" / f"{fecha:%Y%m%d}"
        diag = (lambda etapa, _c=ctx, _n=n: sat_portal.guardar_diagnostico(
            _c, carpeta_diag, f"{cli['rfc']}_{tipo}_intento{_n}_{etapa}", log))
        try:
            log.info(f"  {tipo}: intento {n} de {intentos}")
            pdf, txt = funcion(ctx, cli, credencial, cfg, log, diag=diag)
            archivo = guardar_pdf(salida, cli, "CSF" if tipo == "CSF" else "32D", pdf, fecha)
            datos = lectura_pdf.leer_csf(txt) if tipo == "CSF" else lectura_pdf.leer_32d(txt)
            log.info(f"  {tipo}: OK → {archivo.name}")
            return {"ok": True, "archivo": str(archivo), "datos": datos}
        except sat_portal.ErrorAcceso as e:
            ultimo = str(e)
            log.error(f"  {tipo}: {ultimo}")
            sat_portal.guardar_diagnostico(ctx, salida / "_Diagnostico" / f"{fecha:%Y%m%d}",
                                           f"{cli['rfc']}_{tipo}_intento{n}", log)
            # La e.firma se valida en el propio navegador (no hay bloqueo del SAT por reintentar);
            # se intenta una vez más por si fue un tema de tiempos de carga y luego se detiene.
            if ("rechaz" in ultimo.lower() and n >= 2) or "captcha" in ultimo.lower():
                break
        except Exception as e:
            ultimo = str(e).splitlines()[0] if str(e) else e.__class__.__name__
            log.error(f"  {tipo}: {ultimo}")
            log.debug(traceback.format_exc())
            sat_portal.guardar_diagnostico(ctx, salida / "_Diagnostico" / f"{fecha:%Y%m%d}",
                                           f"{cli['rfc']}_{tipo}_intento{n}", log)
        finally:
            try:
                ctx.close()
            except Exception:
                pass
        time.sleep(5 * n)
    return {"ok": False, "error": ultimo}


def procesar_cliente(p, navegadores, cli, cfg, log, salida, fecha, visible):
    rfc = cli["rfc"]
    res = {"rfc": rfc, "nombre": cli.get("nombre", ""), "metodo": cli.get("metodo", "efirma"),
           "fecha": fecha.strftime("%d/%m/%Y %H:%M"), "alertas": [], "errores": []}
    metodo = res["metodo"]

    # Credenciales y vigencia de la e.firma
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
    credencial = comun.leer_contrasena(servicio, rfc)
    if not credencial:
        res["errores"].append("No hay contraseña guardada en el Administrador de credenciales. Vuelve a registrar al cliente.")
        return res

    # Navegador: e.firma puede ir oculto; CIEC siempre visible (captcha)
    clave = "visible" if (visible or metodo == "ciec") else "oculto"
    if clave not in navegadores:
        b = _lanzar(p, cfg, clave == "visible", log)
        navegadores[clave] = (b, None if clave == "visible" else _ua_normal(b))
    browser, ua = navegadores[clave]

    for tipo, campo in (("CSF", "csf"), ("32D", "opinion")):
        r = procesar_documento(browser, ua, cli, credencial, tipo, cfg, log, salida, fecha)
        res[campo] = r
        if not r["ok"]:
            res["errores"].append(f"{'Constancia' if tipo == 'CSF' else 'Opinión 32-D'}: {r['error']}")
            if "rechaz" in (r.get("error") or "").lower() and \
                    "revisa la e.firma" not in " ".join(res["errores"]).lower():
                res["errores"].append("Si se repite, revisa la e.firma/contraseña registrada de este cliente.")

    # Validaciones de contenido
    if (res.get("csf") or {}).get("ok"):
        d = res["csf"]["datos"]
        if d.get("nombre"):
            res["nombre"] = d["nombre"]
        if d.get("estatus") and d["estatus"] != "ACTIVO":
            res["alertas"].append(f"Estatus en el padrón: {d['estatus']}")
    if (res.get("opinion") or {}).get("ok"):
        s = res["opinion"]["datos"].get("sentido")
        if s == "NEGATIVO":
            motivo = res["opinion"]["datos"].get("motivos")
            res["alertas"].append("Opinión 32-D NEGATIVA" + (f": {motivo[:200]}" if motivo else ""))
        elif not s:
            res["alertas"].append("No se pudo leer el sentido de la Opinión 32-D (revisa el PDF)")
    return res


def main(argv=None):
    ap = argparse.ArgumentParser(description="DelGrow · descarga diaria de CSF y Opinión 32-D")
    ap.add_argument("--visible", action="store_true", help="mostrar el navegador")
    ap.add_argument("--solo", default="", help="RFC(s) separados por coma")
    ap.add_argument("--sin-ventana", action="store_true", help="no mostrar ventana de aviso al terminar")
    args = ap.parse_args(argv)

    cfg = comun.cargar_config()
    salida = comun.carpeta_salida(cfg)
    log = comun.configurar_bitacora(cfg)
    fecha = datetime.now()
    visible = args.visible or bool(cfg.get("mostrar_navegador"))

    clientes = [c for c in comun.cargar_clientes() if c.get("activo", True)]
    if args.solo:
        solo = {x.strip().upper() for x in args.solo.split(",") if x.strip()}
        clientes = [c for c in clientes if c["rfc"].upper() in solo]
    log.info("=" * 70)
    log.info(f"DelGrow · Monitoreo SAT · {fecha:%d/%m/%Y %H:%M} · {len(clientes)} cliente(s)")
    if not clientes:
        log.warning("No hay clientes registrados/activos. Usa 2_registrar_clientes.bat")
        if not args.sin_ventana:
            comun.ventana_aviso("DelGrow · Monitoreo SAT", "No hay clientes registrados. Ejecuta 2_registrar_clientes.bat")
        return 2

    from playwright.sync_api import sync_playwright

    estado = resumen.cargar_estado(salida)
    resultados = []
    with sync_playwright() as p:
        navegadores = {}
        try:
            for cli in clientes:
                log.info(f"» {cli['rfc']}  {cli.get('nombre', '')}")
                try:
                    res = procesar_cliente(p, navegadores, cli, cfg, log, salida, fecha, visible)
                except Exception as e:
                    breve = (str(e).strip().splitlines() or [e.__class__.__name__])[0][:300]
                    log.error(f"  Error inesperado: {breve}")
                    log.debug(traceback.format_exc())
                    res = {"rfc": cli["rfc"], "nombre": cli.get("nombre", ""), "metodo": cli.get("metodo"),
                           "fecha": fecha.strftime("%d/%m/%Y %H:%M"), "alertas": [], "errores": [breve]}
                cambios = resumen.comparar(res, estado.get(res["rfc"], {}))
                res["alertas"] = cambios + res["alertas"]
                if res["errores"]:
                    res["alertas"].append("No se completó la descarga (ver detalle de errores)")
                resumen.actualizar_estado(estado, res)
                resultados.append(res)
        finally:
            for b, _ in navegadores.values():
                try:
                    b.close()
                except Exception:
                    pass

    resumen.guardar_estado(salida, estado)
    resumen.anexar_historial(salida, resultados)
    excel = resumen.generar_excel(salida, resultados, cfg, fecha)
    log.info(f"Resumen: {excel}")

    con_alerta = [r for r in resultados if r["alertas"]]
    ok_total = sum(1 for r in resultados if not r["errores"])
    log.info(f"Terminado: {ok_total}/{len(resultados)} sin errores · {len(con_alerta)} con alertas")
    if con_alerta and not args.sin_ventana and cfg.get("mostrar_ventana_al_terminar", True):
        lineas = []
        for r in con_alerta[:12]:
            lineas.append(f"{r['rfc']}  {r.get('nombre', '')[:35]}")
            lineas += [f"   • {a[:150]}" for a in r["alertas"][:4]]
        if len(con_alerta) > 12:
            lineas.append(f"… y {len(con_alerta) - 12} más (ver Excel)")
        comun.ventana_aviso("DelGrow · Monitoreo SAT — ALERTAS",
                            f"Ejecución del {fecha:%d/%m/%Y %H:%M}\n\n" + "\n".join(lineas) +
                            f"\n\nResumen: {excel.name}")
        if cfg.get("abrir_resumen_si_hay_alertas", True):
            try:
                import os
                os.startfile(str(excel))          # solo Windows
            except Exception:
                pass
    return 0 if ok_total == len(resultados) else 1


if __name__ == "__main__":
    sys.exit(main())
