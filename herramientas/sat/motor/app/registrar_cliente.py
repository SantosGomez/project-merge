# -*- coding: utf-8 -*-
"""
DelGrow® BusinessSolutions · Registro de clientes para el monitoreo SAT.

- e.firma: copia el .cer y el .key a una carpeta privada de tu usuario de Windows (con permisos
  solo para ti) y guarda la contraseña de la clave privada en el Administrador de credenciales.
- CIEC: guarda la contraseña en el Administrador de credenciales; cada día el programa llenará
  RFC y contraseña y tú escribes el captcha.
Ninguna contraseña se escribe en archivos ni sale de esta computadora.
"""
import getpass
import os
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import comun        # noqa: E402
import efirma       # noqa: E402


def elegir_archivo(titulo, tipos):
    try:
        import tkinter as tk
        from tkinter import filedialog
        raiz = tk.Tk()
        raiz.withdraw()
        raiz.attributes("-topmost", True)
        ruta = filedialog.askopenfilename(title=titulo, filetypes=tipos)
        raiz.destroy()
        if ruta:
            return Path(ruta)
    except Exception:
        pass
    ruta = input(f"{titulo} (arrastra el archivo aquí o escribe la ruta): ").strip().strip('"')
    return Path(ruta) if ruta else None


def proteger_carpeta(carpeta: Path):
    """Quita la herencia de permisos y deja acceso solo al usuario actual (Windows)."""
    if os.name != "nt":
        os.chmod(carpeta, 0o700)
        return
    usuario = os.environ.get("USERNAME", "")
    try:
        subprocess.run(["icacls", str(carpeta), "/inheritance:r", "/grant:r", f"{usuario}:(OI)(CI)F"],
                       check=True, capture_output=True)
    except Exception as e:
        print(f"  Aviso: no se pudieron ajustar los permisos de la carpeta ({e}).")


def _guardar_cliente(nuevo):
    clientes = [c for c in comun.cargar_clientes() if c["rfc"] != nuevo["rfc"]]
    clientes.append(nuevo)
    clientes.sort(key=lambda c: c["rfc"])
    comun.guardar_clientes(clientes)


def alta_efirma(cfg):
    print("\n— Alta / actualización con e.firma —")
    cer = elegir_archivo("Selecciona el CERTIFICADO de la e.firma (.cer)", [("Certificado", "*.cer"), ("Todos", "*.*")])
    if not cer or not cer.exists():
        print("  Cancelado.")
        return
    try:
        info = efirma.leer_certificado(cer.read_bytes())
    except efirma.ErrorEfirma as e:
        print(f"  ✗ {e}")
        return
    print("\n" + "\n".join("  " + l for l in efirma.resumen_texto(info).splitlines()))
    if not info["es_fiel"]:
        print("  ✗ Ese archivo es un Certificado de Sello Digital (CSD). El portal del SAT solo acepta la e.firma.")
        return
    if not info["vigente"]:
        print("  ✗ La e.firma no está vigente.")
        return
    key = elegir_archivo("Selecciona la CLAVE PRIVADA de la e.firma (.key)", [("Clave privada", "*.key"), ("Todos", "*.*")])
    if not key or not key.exists():
        print("  Cancelado.")
        return
    contrasena = getpass.getpass("  Contraseña de la clave privada (no se muestra): ")
    try:
        efirma.validar_llave(key.read_bytes(), contrasena, info)
    except efirma.ErrorEfirma as e:
        print(f"  ✗ {e}")
        return
    print("  ✓ La contraseña abre la clave privada y corresponde al certificado.")

    rfc = info["rfc"]
    if not comun.RFC_RE.match(rfc):
        rfc = input("  No se pudo leer el RFC del certificado. Escríbelo: ").strip().upper()
    nombre = input(f"  Nombre corto para carpetas [{info['nombre'][:50]}]: ").strip() or info["nombre"][:50]

    base = comun.carpeta_resguardo(cfg)
    proteger_carpeta(base)
    destino = base / rfc
    destino.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(cer, destino / f"{rfc}.cer")
    shutil.copyfile(key, destino / f"{rfc}.key")
    proteger_carpeta(destino)
    comun.guardar_contrasena(comun.SERVICIO_EFIRMA, rfc, contrasena)
    _guardar_cliente({"rfc": rfc, "nombre": nombre, "metodo": "efirma", "activo": True,
                      "cer": str(destino / f"{rfc}.cer"), "key": str(destino / f"{rfc}.key"),
                      "efirma_vence": info["vigencia_fin"].astimezone().strftime("%d/%m/%Y")})
    print(f"  ✓ {rfc} registrado. Copia de la e.firma en: {destino}")
    print("    Ya puedes borrar o mover la copia original si estaba en Descargas o en una USB.")


def alta_ciec(cfg):
    print("\n— Alta / actualización con CIEC (contraseña del SAT) —")
    print("  Recuerda: con CIEC alguien debe escribir el captcha cada mañana (2 por cliente).")
    rfc = input("  RFC: ").strip().upper()
    if not comun.RFC_RE.match(rfc):
        print("  ✗ RFC con formato inválido.")
        return
    nombre = input("  Nombre corto para carpetas: ").strip() or rfc
    c1 = getpass.getpass("  Contraseña CIEC (no se muestra): ")
    c2 = getpass.getpass("  Repítela: ")
    if not c1 or c1 != c2:
        print("  ✗ Las contraseñas no coinciden.")
        return
    comun.guardar_contrasena(comun.SERVICIO_CIEC, rfc, c1)
    _guardar_cliente({"rfc": rfc, "nombre": nombre, "metodo": "ciec", "activo": True})
    print(f"  ✓ {rfc} registrado con CIEC.")


def listar():
    clientes = comun.cargar_clientes()
    if not clientes:
        print("\n  (sin clientes registrados)")
        return clientes
    print(f"\n  {'#':>2}  {'RFC':<14} {'Acceso':<8} {'Activo':<7} {'e.firma vence':<14} Nombre")
    for i, c in enumerate(clientes, 1):
        print(f"  {i:>2}  {c['rfc']:<14} {c.get('metodo', 'efirma'):<8} {'Sí' if c.get('activo', True) else 'No':<7} "
              f"{c.get('efirma_vence', ''):<14} {c.get('nombre', '')}")
    return clientes


def _elegir(clientes):
    if not clientes:
        return None
    sel = input("  Número de cliente: ").strip()
    if sel.isdigit() and 1 <= int(sel) <= len(clientes):
        return clientes[int(sel) - 1]
    print("  Opción inválida.")
    return None


def alternar_activo():
    clientes = listar()
    c = _elegir(clientes)
    if c:
        c["activo"] = not c.get("activo", True)
        comun.guardar_clientes(clientes)
        print(f"  {c['rfc']} ahora está {'ACTIVO' if c['activo'] else 'INACTIVO'}.")


def eliminar(cfg):
    clientes = listar()
    c = _elegir(clientes)
    if not c:
        return
    if input(f"  ¿Eliminar {c['rfc']} y su contraseña guardada? (s/n): ").strip().lower() != "s":
        return
    comun.borrar_contrasena(comun.SERVICIO_EFIRMA, c["rfc"])
    comun.borrar_contrasena(comun.SERVICIO_CIEC, c["rfc"])
    if c.get("metodo") == "efirma":
        carpeta = comun.carpeta_resguardo(cfg) / c["rfc"]
        if carpeta.exists() and input("  ¿Borrar también la copia de su e.firma del resguardo? (s/n): ").strip().lower() == "s":
            shutil.rmtree(carpeta, ignore_errors=True)
    comun.guardar_clientes([x for x in clientes if x["rfc"] != c["rfc"]])
    print(f"  ✓ {c['rfc']} eliminado.")


def probar():
    clientes = listar()
    c = _elegir(clientes)
    if c:
        import sat_diario
        sat_diario.main(["--visible", "--solo", c["rfc"]])


def reintentar_pendientes():
    import sat_diario
    sat_diario.main(["--visible", "--pendientes", "--sin-segunda-vuelta"])


def main():
    cfg = comun.cargar_config()
    opciones = {
        "1": ("Agregar / actualizar cliente con e.firma (recomendado)", lambda: alta_efirma(cfg)),
        "2": ("Agregar / actualizar cliente con CIEC (captcha manual)", lambda: alta_ciec(cfg)),
        "3": ("Ver clientes registrados", listar),
        "4": ("Activar / desactivar un cliente", alternar_activo),
        "5": ("Eliminar un cliente", lambda: eliminar(cfg)),
        "6": ("Probar ahora con un cliente (navegador visible)", probar),
        "7": ("Reintentar solo lo que faltó hoy (navegador visible)", reintentar_pendientes),
        "0": ("Salir", None),
    }
    while True:
        print("\n" + "=" * 64)
        print("  DelGrow® · Monitoreo SAT · Registro de clientes")
        print("=" * 64)
        for k, (t, _) in opciones.items():
            print(f"  {k}) {t}")
        op = input("\n  Opción: ").strip()
        if op == "0":
            break
        if op in opciones:
            try:
                opciones[op][1]()
            except KeyboardInterrupt:
                print("\n  Cancelado.")
            except Exception as e:
                print(f"  ✗ Error: {e}")


if __name__ == "__main__":
    main()
