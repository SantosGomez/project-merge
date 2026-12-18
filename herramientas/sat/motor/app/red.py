# -*- coding: utf-8 -*-
"""Pruebas rápidas de red hacia el portal del SAT, para saber si una falla es del portal o de la PC.

Se registran en la bitácora: DNS (a qué direcciones apunta), conexión TCP al puerto 443 y la respuesta
HTTPS. Así, cuando la Opinión 32-D no se obtiene, la bitácora dice si el SAT no contestaba.
"""
import http.client
import socket
import ssl
import time
from urllib.parse import urlsplit


def _tcp(ip: str, puerto: int, espera: float):
    t = time.time()
    try:
        with socket.create_connection((ip, puerto), timeout=espera):
            return True, int((time.time() - t) * 1000)
    except Exception as e:
        return False, e.__class__.__name__


def probar(url: str, espera: float = 8.0, https: bool = True) -> dict:
    """Regresa {'host', 'ips', 'tcp': [(ip, ok, ms|error)], 'http': código|None, 'http_error', 'ok', 'texto'}."""
    p = urlsplit(url)
    host, puerto = p.hostname, p.port or 443
    r = {"host": host, "ips": [], "tcp": [], "http": None, "http_error": "", "ok": False}
    try:
        r["ips"] = sorted({a[4][0] for a in socket.getaddrinfo(host, puerto, type=socket.SOCK_STREAM)})
    except Exception as e:
        r["texto"] = f"{host}: no resuelve el nombre ({e.__class__.__name__})"
        return r
    for ip in r["ips"][:4]:
        ok, dato = _tcp(ip, puerto, espera)
        r["tcp"].append((ip, ok, dato))
    alguno = any(ok for _, ok, _ in r["tcp"])
    if alguno and https:
        try:
            c = http.client.HTTPSConnection(host, puerto, timeout=espera * 2, context=ssl.create_default_context())
            c.request("HEAD", p.path or "/", headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
            r["http"] = c.getresponse().status
            c.close()
        except Exception as e:
            r["http_error"] = e.__class__.__name__
    r["ok"] = alguno and (r["http"] is None or r["http"] < 500) and not r["http_error"]
    tcp = ", ".join(f"{ip} {'ok ' + str(d) + ' ms' if ok else 'sin respuesta (' + str(d) + ')'}" for ip, ok, d in r["tcp"])
    http_txt = f"HTTPS {r['http']}" if r["http"] else (f"HTTPS falló ({r['http_error']})" if r["http_error"] else "HTTPS no probado")
    r["texto"] = f"{host}: {tcp}; {http_txt}"
    return r


def disponible(url: str, espera: float = 8.0) -> bool:
    """Solo la conexión TCP (rápido): ¿contesta el servidor?"""
    p = urlsplit(url)
    try:
        ips = sorted({a[4][0] for a in socket.getaddrinfo(p.hostname, p.port or 443, type=socket.SOCK_STREAM)})
    except Exception:
        return False
    return any(_tcp(ip, p.port or 443, espera)[0] for ip in ips[:4])


def responde(url: str, espera: float = 10.0):
    """¿El servidor acepta conexiones? (True, 'NN ms') o (False, 'motivo con detalle').

    v1.9: solo conexión TCP. En la v1.8 la prueba pedía un archivo por HTTPS desde Python y en esta
    PC fallaba siempre al instante (URLError) aunque el SAT estuviera bien: lo más probable es el
    certificado de loginda (los navegadores completan la cadena solos; Python no). Cuando el SAT
    limita la conexión deja de aceptar conexiones (ERR_CONNECTION_TIMED_OUT), y eso sí se ve aquí."""
    p = urlsplit(url)
    try:
        ips = sorted({a[4][0] for a in socket.getaddrinfo(p.hostname, p.port or 443, type=socket.SOCK_STREAM)})
    except Exception as e:
        return False, f"no resuelve el nombre ({e.__class__.__name__})"
    errores = []
    for ip in ips[:4]:
        ok, dato = _tcp(ip, p.port or 443, espera)
        if ok:
            return True, f"{dato} ms"
        errores.append(f"{ip} {dato}")
    return False, "sin conexión: " + ", ".join(errores)
