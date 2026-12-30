# -*- coding: utf-8 -*-
"""
Puente CLI sin interacción para administrar clientes del motor SAT desde Delgrow Flow.

Reutiliza `comun` y `efirma` de `herramientas/sat/motor/app/` sin modificarlos.
Los datos sensibles (.cer, .key en base64 y contraseña) se reciben por stdin en JSON
y nunca por argumentos de línea de comandos ni se imprimen en salida.
"""
import base64
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

MOTOR_APP = Path(__file__).resolve().parent / "motor" / "app"
sys.path.insert(0, str(MOTOR_APP))

import comun  # noqa: E402
import efirma  # noqa: E402


def _leer_json_stdin() -> dict:
    crudo = sys.stdin.read()
    if not crudo.strip():
        return {}
    return json.loads(crudo)


def _salida(datos: dict, codigo: int = 0) -> int:
    print(json.dumps(datos, ensure_ascii=False))
    return codigo


def _proteger_carpeta(carpeta: Path) -> None:
    if os.name != "nt":
        os.chmod(carpeta, 0o700)
        return
    usuario = os.environ.get("USERNAME", "")
    if not usuario:
        return
    try:
        subprocess.run(
            ["icacls", str(carpeta), "/inheritance:r", "/grant:r", f"{usuario}:(OI)(CI)F"],
            check=True,
            capture_output=True,
        )
    except Exception:
        pass


def _resumen_cliente(c: dict) -> dict:
    return {
        "rfc": c.get("rfc", ""),
        "nombre": c.get("nombre", ""),
        "metodo": c.get("metodo", "efirma"),
        "activo": bool(c.get("activo", True)),
        "efirma_vence": c.get("efirma_vence", ""),
    }


def cmd_listar() -> int:
    clientes = [_resumen_cliente(c) for c in comun.cargar_clientes()]
    return _salida({"ok": True, "clientes": clientes})


def cmd_registrar_efirma() -> int:
    datos = _leer_json_stdin()
    cer_b64 = datos.get("cer_b64") or ""
    key_b64 = datos.get("key_b64") or ""
    contrasena = datos.get("contrasena") or ""
    nombre_custom = (datos.get("nombre") or "").strip()

    if not cer_b64 or not key_b64 or not contrasena:
        return _salida({"ok": False, "error": "Falta el archivo .cer, el .key o la contraseña."}, 1)

    try:
        cer_bytes = base64.b64decode(cer_b64, validate=True)
        key_bytes = base64.b64decode(key_b64, validate=True)
    except Exception:
        return _salida({"ok": False, "error": "Los archivos .cer o .key no tienen un formato válido."}, 1)

    try:
        info = efirma.leer_certificado(cer_bytes)
    except efirma.ErrorEfirma as e:
        # El certificado es público: el motivo de su lectura se puede anotar (el de la llave o la contraseña, no).
        return _salida({"ok": False, "error": str(e), "tecnico": str(e.__cause__ or "")}, 1)

    if not info.get("es_fiel"):
        return _salida(
            {"ok": False, "error": "Ese archivo es un Certificado de Sello Digital (CSD). El portal del SAT solo acepta e.firma."},
            1,
        )
    if not info.get("vigente"):
        return _salida({"ok": False, "error": "La e.firma no está vigente."}, 1)

    try:
        efirma.validar_llave(key_bytes, contrasena, info)
    except efirma.ErrorEfirma as e:
        return _salida({"ok": False, "error": str(e)}, 1)

    rfc = (info.get("rfc") or "").strip().upper()
    if not comun.RFC_RE.match(rfc):
        return _salida({"ok": False, "error": "No se pudo leer un RFC válido del certificado."}, 1)

    nombre = (nombre_custom or info.get("nombre") or rfc)[:50]
    cfg = comun.cargar_config()
    base = comun.carpeta_resguardo(cfg)
    _proteger_carpeta(base)
    destino = base / rfc
    destino.mkdir(parents=True, exist_ok=True)
    (destino / f"{rfc}.cer").write_bytes(cer_bytes)
    (destino / f"{rfc}.key").write_bytes(key_bytes)
    _proteger_carpeta(destino)

    comun.guardar_contrasena(comun.SERVICIO_EFIRMA, rfc, contrasena)

    nuevo = {
        "rfc": rfc,
        "nombre": nombre,
        "metodo": "efirma",
        "activo": True,
        "cer": str(destino / f"{rfc}.cer"),
        "key": str(destino / f"{rfc}.key"),
        "efirma_vence": info["vigencia_fin"].astimezone().strftime("%d/%m/%Y"),
    }
    clientes = [c for c in comun.cargar_clientes() if c.get("rfc") != rfc]
    clientes.append(nuevo)
    clientes.sort(key=lambda c: c.get("rfc", ""))
    comun.guardar_clientes(clientes)

    return _salida({"ok": True, "cliente": _resumen_cliente(nuevo)})


def cmd_alternar() -> int:
    datos = _leer_json_stdin()
    rfc = (datos.get("rfc") or "").strip().upper()
    activo = bool(datos.get("activo", True))
    clientes = comun.cargar_clientes()
    encontrado = None
    for c in clientes:
        if c.get("rfc") == rfc:
            c["activo"] = activo
            encontrado = c
            break
    if not encontrado:
        return _salida({"ok": False, "error": "No se encontró ese RFC en el motor."}, 1)
    comun.guardar_clientes(clientes)
    return _salida({"ok": True, "cliente": _resumen_cliente(encontrado)})


def cmd_eliminar() -> int:
    datos = _leer_json_stdin()
    rfc = (datos.get("rfc") or "").strip().upper()
    clientes = comun.cargar_clientes()
    existe = any(c.get("rfc") == rfc for c in clientes)
    if not existe:
        return _salida({"ok": False, "error": "No se encontró ese RFC en el motor."}, 1)
    comun.borrar_contrasena(comun.SERVICIO_EFIRMA, rfc)
    comun.borrar_contrasena(comun.SERVICIO_CIEC, rfc)
    cfg = comun.cargar_config()
    carpeta = comun.carpeta_resguardo(cfg) / rfc
    if carpeta.exists():
        shutil.rmtree(carpeta, ignore_errors=True)
    comun.guardar_clientes([c for c in clientes if c.get("rfc") != rfc])
    return _salida({"ok": True, "rfc": rfc})


def main() -> int:
    if len(sys.argv) < 2:
        return _salida({"ok": False, "error": "Falta el subcomando."}, 1)
    accion = sys.argv[1]
    if accion == "listar":
        return cmd_listar()
    if accion == "registrar-efirma":
        return cmd_registrar_efirma()
    if accion == "alternar":
        return cmd_alternar()
    if accion == "eliminar":
        return cmd_eliminar()
    return _salida({"ok": False, "error": f"Acción desconocida: {accion}"}, 1)


if __name__ == "__main__":
    sys.exit(main())
