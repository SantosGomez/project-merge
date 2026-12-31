# -*- coding: utf-8 -*-
"""Descargas pedidas desde «Seguridad social» (rebanada 206): lo que repse_diario.py e imss_diario.py avisan al terminar con --pedida."""

import os

import recoger_buzon

MAX_MENSAJE = 500


def resumen(cuantos, resultados, faltan=0):
    """«2 de 3 clientes guardados.» Sin RFC ni nombres. `faltan`: los que no cupieron en esta corrida."""
    if not cuantos:
        return "No había clientes por descargar."
    bien = resultados.count("ok")
    texto = f"{bien} de {cuantos} {'cliente guardado' if cuantos == 1 else 'clientes guardados'}."
    if "captcha" in resultados:
        texto += " El portal pidió un captcha: se puede volver a pedir mañana."
    elif bien < cuantos:
        texto += " El motivo de cada uno está en la bitácora de la PC."
    return f"{texto} {'Queda' if faltan == 1 else 'Quedan'} {faltan} por descargar: vuelve a pedirla." if faltan else texto


def avisar(portal, estado, mensaje):
    """Cierra la descarga en curso. Si no se puede solo se dice: no debe tapar cómo terminó la corrida."""
    try:
        base, clave = (os.environ.get("DELGROWFLOW_URL") or "").rstrip("/"), os.environ.get("SAT_API_KEY") or ""
        codigo, pedidas = recoger_buzon.llamar(base, clave, "GET", "/sat/buzon/descargas")
        pedida = pedidas.get(portal) if codigo == 200 and isinstance(pedidas, dict) else None
        if pedida and pedida["estado"] == "en_curso":
            codigo, _ = recoger_buzon.llamar(base, clave, "POST", f"/sat/buzon/descargas/{portal}/resultado",
                                             {"id": pedida["id"], "estado": estado, "mensaje": mensaje[:MAX_MENSAJE]})
            if codigo == 200:
                return
        print("No se pudo avisar a Delgrow Flow cómo terminó la descarga pedida.")
    except Exception as e:
        print(f"No se pudo avisar a Delgrow Flow cómo terminó la descarga pedida ({type(e).__name__}).")
