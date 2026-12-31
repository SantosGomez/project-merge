# -*- coding: utf-8 -*-
"""
DelGrow® BusinessSolutions · Panel del Monitoreo SAT (v2.0)

Ventana para ver de un vistazo cómo quedó cada cliente (Constancia, Opinión 32-D, e.firma) y para
ejecutar el programa sin ventanas negras. Se abre con «Abrir panel.bat» o con el acceso directo
«Monitoreo SAT DelGrow» del escritorio.

La descarga sigue siendo la misma de siempre (sat_diario.py); el panel solo la lanza y lee lo que deja
en «SAT Diario»: _Sistema\\Estado (último estado, descargas de hoy, corrida en curso) y la bitácora.
"""
import os
import subprocess
import sys
import threading
import time
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import comun        # noqa: E402
import rutas        # noqa: E402

NAVY, SKY, TEXTO2, GRIS, GRIS2, BLANCO = "#111E30", "#5ABBF1", "#46536A", "#E5E6EB", "#F5F6F8", "#FFFFFF"
ROJO_F, ROJO_T, AMBAR_F, AMBAR_T, VERDE_T = "#FDECEC", "#9B1C1C", "#FFF4DD", "#7A4B00", "#1E6B3A"
F = "Arial"
ESTATUS_OK = ("ACTIVO", "REACTIVADO")
TAREAS = ("DelGrow - Monitoreo SAT diario", "DelGrow - Monitoreo SAT reintentos")
AYUDA = "Doble clic: abrir la carpeta del cliente · Clic derecho: más opciones"


# ============================================================================ datos (sin ventana)
def _dias_para(fecha_txt: str):
    try:
        return (datetime.strptime(fecha_txt[:10], "%d/%m/%Y").date() - datetime.now().date()).days
    except (ValueError, TypeError):
        return None


def _es_hoy(fecha_txt: str) -> bool:
    return bool(fecha_txt) and fecha_txt[:10] == datetime.now().strftime("%d/%m/%Y")


_VENCE = {}


def _vence_certificado(cli: dict) -> str:
    """Vigencia leída del .cer resguardado (si la corrida aún no la ha registrado)."""
    ruta = cli.get("cer") or ""
    if ruta not in _VENCE:
        try:
            import efirma
            info = efirma.leer_certificado(Path(ruta).read_bytes())
            _VENCE[ruta] = info["vigencia_fin"].astimezone().strftime("%d/%m/%Y")
        except Exception:
            _VENCE[ruta] = ""
    return _VENCE[ruta]


def datos_panel(salida: Path, clientes: list) -> dict:
    """Todo lo que muestra el panel, armado con los archivos de estado. Regresa
    {'filas': [...], 'kpi': {...}, 'ultima': 'dd/mm/aaaa hh:mm' | '', 'corrida': {...} | None}."""
    R = rutas.Rutas(salida)
    estado = rutas.leer_json(R.ultimo_estado)
    hoy = rutas.leer_json(R.registro_dia(datetime.now()))
    filas, ultima = [], None
    k = {"clientes": 0, "csf": 0, "opinion": 0, "positivas": 0, "alertas": 0, "efirma": 0}
    for c in clientes:
        if not c.get("activo", True):
            continue
        rfc = c["rfc"].upper()
        e = estado.get(rfc, {})
        reg = hoy.get(rfc, {})
        k["clientes"] += 1
        try:
            ultima = max(ultima, datetime.strptime(e.get("ultima_revision", ""), "%d/%m/%Y %H:%M")) \
                if ultima else datetime.strptime(e.get("ultima_revision", ""), "%d/%m/%Y %H:%M")
        except ValueError:
            pass
        csf_hoy = "CSF" in reg or _es_hoy(e.get("fecha_csf", ""))
        op_hoy = "32D" in reg or _es_hoy(e.get("fecha_opinion", ""))
        k["csf"] += csf_hoy
        k["opinion"] += op_hoy
        opinion = (e.get("opinion") or "").upper()
        k["positivas"] += opinion.startswith("POSITIV") and op_hoy
        estatus = (e.get("estatus") or "").upper()
        errores = [x for x in e.get("errores") or [] if x]
        alertas = [a for a in e.get("alertas") or [] if not a.startswith("No se completó la descarga")]
        if c.get("metodo") == "ciec":
            efirma_txt, dias = "CIEC", None
        else:
            vence = e.get("efirma_vence", "") or _vence_certificado(c)
            dias = _dias_para(vence)
            efirma_txt = vence or "—"
            if dias is not None:
                efirma_txt = "Vencida" if dias < 0 else (f"{vence}  ({dias} d)" if dias <= 30 else vence)
                k["efirma"] += dias <= 30
        if opinion.startswith("NEGATIV") or (estatus and estatus not in ESTATUS_OK) or (dias is not None and dias < 0):
            nivel = "alerta"
        elif errores or (dias is not None and dias <= 30) or not (csf_hoy and op_hoy):
            nivel = "aviso"
        else:
            nivel = "ok"
        if alertas or nivel == "alerta":
            k["alertas"] += 1
        notas = errores[:1] + alertas[:2]
        filas.append({
            "rfc": rfc, "nombre": c.get("nombre") or e.get("nombre", ""), "nivel": nivel,
            "csf": ("Hoy" if csf_hoy else (e.get("fecha_csf", "")[:10] or "Pendiente")),
            "estatus": estatus.title() if estatus else "—",
            "opinion": (("● " if op_hoy else "○ ") + opinion.title()) if opinion else ("Pendiente" if not op_hoy else "—"),
            "efirma": efirma_txt,
            "notas": " · ".join(notas) if notas else "Sin novedades",
        })
    orden = {"alerta": 0, "aviso": 1, "ok": 2}
    filas.sort(key=lambda f: (orden[f["nivel"]], f["rfc"]))
    corrida = rutas.candado_activo(R)
    return {"filas": filas, "kpi": k, "ultima": ultima.strftime("%d/%m/%Y %H:%M") if ultima else "",
            "corrida": corrida}


def proxima_corrida() -> str:
    """Siguiente ejecución programada en Windows (lo que diga el Programador de tareas)."""
    if os.name != "nt":
        return ""
    proximas = []
    for t in TAREAS:
        try:
            r = subprocess.run(["schtasks", "/Query", "/TN", t, "/FO", "CSV", "/NH"], capture_output=True,
                               text=True, timeout=10, creationflags=0x08000000)
            partes = [p.strip('"') for p in r.stdout.strip().splitlines()[0].split('","')] if r.stdout.strip() else []
            if len(partes) >= 2 and partes[1][:2].isdigit():
                f = datetime.strptime(partes[1][:16], "%d/%m/%Y %H:%M")
                if "p" in partes[1][16:].lower() and f.hour < 12:      # formato de 12 h («p. m.»)
                    f = f.replace(hour=f.hour + 12)
                proximas.append(f)
        except Exception:
            continue
    return min(proximas).strftime("%d/%m/%Y %H:%M") if proximas else ""


# ============================================================================ ventana
class Panel:
    def __init__(self, raiz, revisando=False):
        import tkinter as tk
        from tkinter import ttk
        self.tk, self.ttk = tk, ttk
        self.raiz = raiz
        self.cfg = comun.cargar_config()
        self.salida = comun.carpeta_salida(self.cfg)
        self.R = rutas.Rutas(self.salida)
        self.firma = None
        self.proxima = ""
        self._proxima_nueva = False
        self._revisando = time.time() if revisando else 0
        self.proceso = None
        self.imagenes = []
        raiz.title("DelGrow · Monitoreo SAT")
        raiz.geometry("1220x780")
        raiz.minsize(980, 600)
        raiz.configure(bg=GRIS2)
        self._icono()
        self._estilos()
        self._encabezado()
        self._indicadores()
        self._tabla()
        self._botones()
        self._bitacora()
        self.refrescar(forzar=True)
        threading.Thread(target=self._buscar_proxima, daemon=True).start()
        self.raiz.after(3000, self._ciclo)

    # -- apariencia -----------------------------------------------------------------
    @staticmethod
    def _archivo_marca(nombre):
        """Archivo oficial de la marca: el que viene con el programa o el de la carpeta de la marca."""
        propio = comun.APP_DIR / "recursos" / nombre
        if propio.exists():
            return propio
        docs = Path(os.environ.get("USERPROFILE", str(Path.home()))) / "Documents" / \
            "Delgrow Business Solutions - Marca Registrada"
        hallados = list(docs.rglob(nombre)) if docs.exists() else []
        return hallados[0] if hallados else None

    @staticmethod
    def _con_area_libre(img):
        """Quita el lienzo transparente sobrante y deja el área de seguridad del manual (½ de la altura
        del isotipo alrededor). No toca el logotipo."""
        caja = img.split()[-1].getbbox()
        if not caja:
            return img
        x0, y0, x1, y1 = caja
        m = (y1 - y0) // 2
        return img.crop((max(0, x0 - m), max(0, y0 - m), min(img.width, x1 + m), min(img.height, y1 + m)))

    @staticmethod
    def _cuadro_icono(img):
        """Isotipo en cuadro con un margen pequeño, para que se distinga a 16 y 32 px."""
        caja = img.split()[-1].getbbox()
        if caja:
            x0, y0, x1, y1 = caja
            m = int((y1 - y0) * 0.08)
            img = img.crop((max(0, x0 - m), max(0, y0 - m), min(img.width, x1 + m), min(img.height, y1 + m)))
        from PIL import Image
        lado = max(img.size)
        cuadro = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
        cuadro.paste(img, ((lado - img.width) // 2, (lado - img.height) // 2))
        return cuadro

    def _logo(self, alto):
        try:
            from PIL import Image, ImageTk
            ruta = self._archivo_marca("DELGROW_LOGO-OF_T.png")      # versión para fondo navy
            if not ruta:
                return None
            img = self._con_area_libre(Image.open(ruta).convert("RGBA"))
            img = img.resize((int(img.width * alto / img.height), alto), Image.LANCZOS)
            foto = ImageTk.PhotoImage(img)
            self.imagenes.append(foto)
            return foto
        except Exception:
            return None

    def _icono(self):
        try:
            ico = comun.APP_DIR / "recursos" / "delgrow.ico"
            if not ico.exists():
                from PIL import Image
                ruta = self._archivo_marca("DELGROW_ISOTIPO-OF.png")
                if ruta:
                    self._cuadro_icono(Image.open(ruta).convert("RGBA")).save(
                        ico, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (256, 256)])
            if ico.exists() and os.name == "nt":
                self.raiz.iconbitmap(default=str(ico))
        except Exception:
            pass
        try:                                   # también en grande (barra de tareas, Alt+Tab)
            from PIL import Image, ImageTk
            ruta = self._archivo_marca("DELGROW_ISOTIPO-OF.png")
            if ruta:
                img = self._cuadro_icono(Image.open(ruta).convert("RGBA"))
                grandes = [ImageTk.PhotoImage(img.resize((n, n), Image.LANCZOS)) for n in (256, 48, 32, 16)]
                self.imagenes.extend(grandes)
                self.raiz.iconphoto(True, *grandes)
        except Exception:
            pass

    def _estilos(self):
        s = self.ttk.Style()
        try:
            s.theme_use("clam")
        except Exception:
            pass
        s.configure(".", font=(F, 10), background=GRIS2, foreground=NAVY)
        s.configure("Treeview", font=(F, 10), rowheight=30, background=BLANCO, fieldbackground=BLANCO,
                    foreground=NAVY, borderwidth=0)
        s.configure("Treeview.Heading", font=(F, 10, "bold"), background=NAVY, foreground=BLANCO,
                    relief="flat", padding=(8, 7))
        s.map("Treeview.Heading", background=[("active", "#1D2E47")])
        s.map("Treeview", background=[("selected", "#D6ECFB")], foreground=[("selected", NAVY)])
        s.configure("Primario.TButton", font=(F, 10, "bold"), background=NAVY, foreground=BLANCO,
                    padding=(16, 9), borderwidth=0)
        s.map("Primario.TButton", background=[("disabled", "#8A93A3"), ("active", "#1D2E47")])
        s.configure("Normal.TButton", font=(F, 10), background=BLANCO, foreground=NAVY, padding=(14, 9),
                    bordercolor=GRIS, borderwidth=1)
        s.map("Normal.TButton", background=[("disabled", GRIS2), ("active", "#EAF5FD")],
              foreground=[("disabled", "#9AA3B2")])
        s.configure("Vertical.TScrollbar", background=GRIS, troughcolor=GRIS2, borderwidth=0, arrowsize=12)

    def _encabezado(self):
        tk = self.tk
        enc = tk.Frame(self.raiz, bg=NAVY, height=86)
        enc.pack(fill="x")
        enc.pack_propagate(False)
        logo = self._logo(66)
        if logo:
            tk.Label(enc, image=logo, bg=NAVY).pack(side="left", padx=(22, 16))
        else:
            tk.Label(enc, text="DelGrow®", font=(F, 20, "bold"), fg=BLANCO, bg=NAVY).pack(side="left", padx=22)
        textos = tk.Frame(enc, bg=NAVY)
        textos.pack(side="left", pady=16)
        tk.Label(textos, text="Monitoreo SAT", font=(F, 17, "bold"), fg=BLANCO, bg=NAVY).pack(anchor="w")
        tk.Label(textos, text="Constancia de Situación Fiscal y Opinión del cumplimiento 32-D",
                 font=(F, 10), fg="#C9D3E3", bg=NAVY).pack(anchor="w")
        der = tk.Frame(enc, bg=NAVY)
        der.pack(side="right", padx=22)
        self.lbl_estado = tk.Label(der, text="", font=(F, 11, "bold"), fg=BLANCO, bg=NAVY, anchor="e")
        self.lbl_estado.pack(anchor="e")
        self.lbl_sub = tk.Label(der, text="", font=(F, 9), fg="#C9D3E3", bg=NAVY, anchor="e")
        self.lbl_sub.pack(anchor="e")
        tk.Frame(self.raiz, bg=SKY, height=3).pack(fill="x")       # acento

    def _indicadores(self):
        tk = self.tk
        fila = tk.Frame(self.raiz, bg=GRIS2)
        fila.pack(fill="x", padx=18, pady=(14, 6))
        self.kpis = {}
        for clave, titulo in (("clientes", "Clientes"), ("csf", "Constancias de hoy"),
                              ("opinion", "Opiniones 32-D de hoy"), ("alertas", "Con alerta"),
                              ("efirma", "e.firma vencida o por vencer")):
            caja = tk.Frame(fila, bg=BLANCO, highlightbackground=GRIS, highlightthickness=1)
            caja.pack(side="left", fill="x", expand=True, padx=(0, 10))
            valor = tk.Label(caja, text="—", font=(F, 20, "bold"), fg=NAVY, bg=BLANCO)
            valor.pack(anchor="w", padx=14, pady=(10, 0))
            tk.Label(caja, text=titulo, font=(F, 9), fg=TEXTO2, bg=BLANCO).pack(anchor="w", padx=14, pady=(0, 10))
            self.kpis[clave] = (caja, valor)

    def _tabla(self):
        tk, ttk = self.tk, self.ttk
        marco = tk.Frame(self.raiz, bg=GRIS2)
        marco.pack(fill="both", expand=True, padx=18, pady=(8, 6))
        cols = (("rfc", "RFC", 125, "w"), ("nombre", "Cliente", 300, "w"), ("csf", "Constancia", 95, "center"),
                ("estatus", "Estatus", 105, "center"), ("opinion", "Opinión 32-D", 115, "center"),
                ("efirma", "e.firma vence", 150, "center"), ("notas", "Observaciones", 250, "w"))
        self.arbol = ttk.Treeview(marco, columns=[c[0] for c in cols], show="headings", selectmode="browse")
        for clave, titulo, ancho, al in cols:
            self.arbol.heading(clave, text=titulo, anchor=al)
            self.arbol.column(clave, width=ancho, minwidth=60, anchor=al, stretch=clave in ("nombre", "notas"))
        self.arbol.tag_configure("ok", background=BLANCO, foreground=NAVY)
        self.arbol.tag_configure("ok2", background=GRIS2, foreground=NAVY)
        self.arbol.tag_configure("aviso", background=AMBAR_F, foreground=AMBAR_T)
        self.arbol.tag_configure("alerta", background=ROJO_F, foreground=ROJO_T)
        barra = ttk.Scrollbar(marco, orient="vertical", command=self.arbol.yview)
        self.arbol.configure(yscrollcommand=barra.set)
        self.arbol.pack(side="left", fill="both", expand=True)
        barra.pack(side="right", fill="y")
        self.arbol.bind("<Double-1>", lambda e: self._abrir_cliente())
        self.arbol.bind("<Button-3>", self._menu)
        self.menu = tk.Menu(self.raiz, tearoff=0, font=(F, 10))
        self.menu.add_command(label="Abrir Constancia vigente", command=lambda: self._abrir_vigente("CSF"))
        self.menu.add_command(label="Abrir Opinión 32-D vigente", command=lambda: self._abrir_vigente("32D"))
        self.menu.add_command(label="Abrir carpeta del cliente", command=self._abrir_cliente)
        self.menu.add_separator()
        self.menu.add_command(label="Descargar solo este cliente", command=self._solo_cliente)
        self.menu.add_command(label="Copiar RFC", command=self._copiar_rfc)
        pie = tk.Frame(self.raiz, bg=GRIS2)
        pie.pack(fill="x", padx=20)
        self.lbl_detalle = tk.Label(pie, text=AYUDA, font=(F, 8), fg=TEXTO2, bg=GRIS2, anchor="w", justify="left")
        self.lbl_detalle.pack(side="left", fill="x", expand=True)
        self.arbol.bind("<<TreeviewSelect>>", self._detalle)
        self.ver_nav = tk.BooleanVar(value=False)
        tk.Checkbutton(pie, text="Mostrar el navegador al ejecutar", variable=self.ver_nav, font=(F, 8), fg=TEXTO2,
                       bg=GRIS2, activebackground=GRIS2, selectcolor=BLANCO, bd=0,
                       highlightthickness=0).pack(side="right")

    def _botones(self):
        tk, ttk = self.tk, self.ttk
        barra = tk.Frame(self.raiz, bg=GRIS2)
        barra.pack(fill="x", padx=18, pady=(8, 4))
        self.b_ejecutar = ttk.Button(barra, text="►  Ejecutar ahora", style="Primario.TButton",
                                     command=lambda: self._lanzar([], "Ejecutar ahora"))
        self.b_reintentar = ttk.Button(barra, text="Reintentar pendientes", style="Normal.TButton",
                                       command=lambda: self._lanzar(["--pendientes", "--sin-segunda-vuelta"],
                                                                    "Reintentar pendientes"))
        self.b_archivar = ttk.Button(barra, text="Descargas manuales", style="Normal.TButton",
                                     command=self._descargas_manuales)
        self.b_ejecutar.pack(side="left")
        self.b_reintentar.pack(side="left", padx=(8, 0))
        self.b_archivar.pack(side="left", padx=(8, 0))
        for texto, fn in (("Bitácora", self._abrir_bitacora), ("Resumen de hoy", self._abrir_resumen),
                          ("Abrir carpeta", lambda: self._abrir(self.R.clientes)),
                          ("+  Registrar cliente", self._registrar)):
            ttk.Button(barra, text=texto, style="Normal.TButton", command=fn).pack(side="right", padx=(8, 0))

    def _bitacora(self):
        tk = self.tk
        marco = tk.Frame(self.raiz, bg=NAVY)
        marco.pack(fill="x", padx=18, pady=(6, 14))
        tk.Label(marco, text="Actividad de hoy", font=(F, 9, "bold"), fg="#C9D3E3", bg=NAVY).pack(anchor="w", padx=10,
                                                                                                pady=(6, 0))
        self.texto = tk.Text(marco, height=6, bg=NAVY, fg="#DCE3EE", font=("Consolas", 9), relief="flat",
                             wrap="none", padx=10, pady=4, insertbackground=NAVY)
        self.texto.pack(fill="x")
        self.texto.configure(state="disabled")

    # -- datos en pantalla ---------------------------------------------------------
    def _firma_archivos(self):
        firma = []
        for p in (self.R.ultimo_estado, self.R.registro_dia(datetime.now()), self.R.candado, comun.ruta_clientes(),
                  comun.ruta_sin_descarga()):
            try:
                firma.append(p.stat().st_mtime)
            except OSError:
                firma.append(0)
        return tuple(firma)

    def refrescar(self, forzar=False):
        firma = self._firma_archivos()
        if not forzar and firma == self.firma:
            return
        self.firma = firma
        d = datos_panel(self.salida, comun.clientes_por_descargar())
        k = d["kpi"]
        n = k["clientes"] or 0
        self._kpi("clientes", str(n), False)
        self._kpi("csf", f"{k['csf']}/{n}", k["csf"] < n)
        self._kpi("opinion", f"{k['opinion']}/{n}", k["opinion"] < n)
        self._kpi("alertas", str(k["alertas"]), k["alertas"] > 0, rojo=True)
        self._kpi("efirma", str(k["efirma"]), k["efirma"] > 0)
        sel = self._seleccion()
        self.arbol.delete(*self.arbol.get_children())
        for i, f in enumerate(d["filas"]):
            tag = f["nivel"] if f["nivel"] != "ok" else ("ok" if i % 2 == 0 else "ok2")
            self.arbol.insert("", "end", iid=f["rfc"], tags=(tag,),
                              values=(f["rfc"], f["nombre"], f["csf"], f["estatus"], f["opinion"], f["efirma"],
                                      f["notas"]))
        if sel and self.arbol.exists(sel):
            self.arbol.selection_set(sel)
        corre = d["corrida"]
        if corre:
            avance = corre.get("avance") or "iniciando"
            self.lbl_estado.configure(text=f"●  Corrida en curso · {avance}", fg=SKY)
            desde = (corre.get("inicio") or "")[11:16]
            self.lbl_sub.configure(text=f"Desde las {desde}  ·  {corre.get('cliente') or ''}")
        else:
            completos = min(k["csf"], k["opinion"])
            self.lbl_estado.configure(text=(f"Última revisión: {d['ultima']}" if d["ultima"] else "Sin revisiones aún"),
                                      fg=BLANCO)
            sub = f"{completos} de {n} clientes completos hoy"
            if self.proxima:
                sub += f"  ·  Próxima corrida: {self.proxima}"
            self.lbl_sub.configure(text=sub)
        ocupado = bool(corre) or (self.proceso is not None and self.proceso.poll() is None)
        for b in (self.b_ejecutar, self.b_reintentar, self.b_archivar):
            b.state(["disabled"] if ocupado else ["!disabled"])

    def _kpi(self, clave, valor, atencion, rojo=False):
        caja, lbl = self.kpis[clave]
        color = (ROJO_T if rojo else AMBAR_T) if atencion else NAVY
        fondo = (ROJO_F if rojo else AMBAR_F) if atencion else BLANCO
        lbl.configure(text=valor, fg=color, bg=fondo)
        caja.configure(bg=fondo)
        for w in caja.winfo_children():
            w.configure(bg=fondo)

    def _leer_bitacora(self):
        archivo = self.R.bitacora / f"ejecucion_{datetime.now():%Y%m%d}.log"
        try:
            with open(archivo, encoding="utf-8", errors="replace") as f:
                lineas = f.readlines()[-60:]
        except OSError:
            lineas = ["Aún no hay actividad hoy.\n"]
        texto = "".join(l[11:] if l[:2].isdigit() and l[2] == "/" else l for l in lineas)   # sin la fecha
        self.texto.configure(state="normal")
        self.texto.delete("1.0", "end")
        self.texto.insert("end", texto)
        self.texto.see("end")
        self.texto.configure(state="disabled")

    def _aviso_instalacion(self):
        """Cuando termina la revisión de una carpeta movida, avisa qué se reacomodó."""
        if not self._revisando:
            return
        marca = comun.APP_DIR / "recursos" / "instalacion.ok"
        try:
            if marca.stat().st_mtime < self._revisando - 2:
                if time.time() - self._revisando > 120:
                    self._revisando = 0
                return
            lineas = marca.read_text(encoding="utf-8-sig").splitlines()
        except OSError:
            if time.time() - self._revisando > 120:
                self._revisando = 0
            return
        self._revisando = 0
        notas = lineas[2] if len(lineas) > 2 else ""
        if "tareas programadas" in notas:
            from tkinter import messagebox
            messagebox.showinfo("Monitoreo SAT", "El programa cambió de carpeta y ya quedó reacomodado:\n\n» "
                                + notas.replace("; ", "\n» "))
            self._proxima_nueva = True
            threading.Thread(target=self._buscar_proxima, daemon=True).start()

    def _ciclo(self):
        try:
            self._aviso_instalacion()
            self.refrescar(forzar=self._proxima_nueva)
            self._proxima_nueva = False
            self._leer_bitacora()
        finally:
            self.raiz.after(3000, self._ciclo)

    def _buscar_proxima(self):          # corre en otro hilo: solo deja el dato; la ventana lo toma en _ciclo
        self.proxima = proxima_corrida()
        self._proxima_nueva = True

    # -- acciones --------------------------------------------------------------------
    def _python(self, consola=False):
        """python.exe del programa (el panel corre con pythonw.exe, que no sirve para la consola)."""
        exe = Path(sys.executable)
        if exe.name.lower() == "pythonw.exe" and exe.with_name("python.exe").exists():
            return str(exe.with_name("python.exe"))
        return str(exe)

    def _lanzar(self, extra, titulo):
        from tkinter import messagebox
        corre = rutas.candado_activo(self.R)
        if corre:
            messagebox.showinfo("Monitoreo SAT", f"Ya hay una corrida en curso desde las "
                                                 f"{(corre.get('inicio') or '')[11:16]}. Espera a que termine.")
            return
        args = [self._python(), str(comun.APP_DIR / "sat_diario.py"), "--sin-ventana", *extra]
        if self.ver_nav.get():
            args.append("--visible")
        env = dict(os.environ, PYTHONUTF8="1", PYTHONIOENCODING="utf-8")
        flags = 0x08000000 if os.name == "nt" else 0          # sin ventana negra
        self.proceso = subprocess.Popen(args, cwd=str(comun.RAIZ), env=env, creationflags=flags,
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.lbl_estado.configure(text=f"●  {titulo}: iniciando…", fg=SKY)
        for b in (self.b_ejecutar, self.b_reintentar, self.b_archivar):
            b.state(["disabled"])

    def _descargas_manuales(self):
        from tkinter import messagebox
        self.R.entrada.mkdir(parents=True, exist_ok=True)
        pdfs = [p for p in self.R.entrada.iterdir() if p.is_file() and p.suffix.lower() == ".pdf"]
        if not pdfs:
            self._abrir(self.R.entrada)
            messagebox.showinfo("Descargas manuales",
                                "Deja en esta carpeta los PDF que bajes tú del SAT (Constancia u Opinión 32-D) "
                                "y vuelve a presionar «Descargas manuales» para acomodarlos.")
            return
        self._lanzar(["--archivar"], f"Acomodando {len(pdfs)} PDF")

    def _registrar(self):
        flags = 0x00000010 if os.name == "nt" else 0          # consola propia (pide datos)
        subprocess.Popen([self._python(consola=True), str(comun.APP_DIR / "registrar_cliente.py")],
                         cwd=str(comun.RAIZ), creationflags=flags)

    def _detalle(self, _evento=None):
        rfc = self._seleccion()
        if not rfc or not self.arbol.exists(rfc):
            self.lbl_detalle.configure(text=AYUDA, fg=TEXTO2)
            return
        v = self.arbol.item(rfc, "values")
        self.lbl_detalle.configure(text=f"{v[0]} · {v[1]}:  {v[6]}", fg=NAVY,
                                   wraplength=max(400, self.raiz.winfo_width() - 260))

    def _seleccion(self):
        sel = self.arbol.selection()
        return sel[0] if sel else None

    def _menu(self, evento):
        fila = self.arbol.identify_row(evento.y)
        if fila:
            self.arbol.selection_set(fila)
            self.menu.tk_popup(evento.x_root, evento.y_root)

    def _cliente(self, rfc):
        c = next((c for c in comun.cargar_clientes() if c["rfc"].upper() == rfc), {"rfc": rfc})
        return c

    def _abrir_cliente(self):
        rfc = self._seleccion()
        if rfc:
            self._abrir(self.R.cliente(self._cliente(rfc)))

    def _abrir_vigente(self, tipo):
        from tkinter import messagebox
        rfc = self._seleccion()
        if not rfc:
            return
        p = self.R.vigente(self._cliente(rfc), tipo, crear=False)
        if p.exists():
            self._abrir(p)
        else:
            messagebox.showinfo("Monitoreo SAT", "Todavía no hay un PDF vigente de este cliente.")

    def _solo_cliente(self):
        rfc = self._seleccion()
        if rfc:
            self._lanzar(["--solo", rfc, "--sin-segunda-vuelta"], f"Descargando {rfc}")

    def _copiar_rfc(self):
        rfc = self._seleccion()
        if rfc:
            self.raiz.clipboard_clear()
            self.raiz.clipboard_append(rfc)

    def _abrir_bitacora(self):
        self._abrir(self.R.bitacora / f"ejecucion_{datetime.now():%Y%m%d}.log", respaldo=self.R.bitacora)

    def _abrir_resumen(self):
        hoy = self.R.resumen_excel(datetime.now())
        if hoy.exists():
            return self._abrir(hoy)
        todos = sorted(self.R.resumenes.rglob("Resumen SAT *.xlsx"), key=lambda p: p.stat().st_mtime)
        self._abrir(todos[-1] if todos else self.R.resumenes)

    def _abrir(self, ruta: Path, respaldo: Path = None):
        from tkinter import messagebox
        ruta = ruta if ruta.exists() else (respaldo if respaldo and respaldo.exists() else None)
        if ruta is None:
            messagebox.showinfo("Monitoreo SAT", "Todavía no existe; se crea en la primera corrida.")
            return
        try:
            os.startfile(str(ruta))          # Windows
        except AttributeError:
            subprocess.Popen(["xdg-open", str(ruta)])


AUMID = "DelGrow.MonitoreoSAT"     # el mismo que llevan los accesos (acceso_directo.ps1)


def _identificar_app():
    """Windows agrupa y ancla la ventana con este identificador (y no como «pythonw.exe»): al anclarla
    a la barra de tareas usa el acceso «Monitoreo SAT DelGrow», que sí sabe cómo abrir el panel."""
    try:
        import ctypes
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(AUMID)
    except Exception:
        pass


def _powershell(script: str):
    return subprocess.Popen(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden",
                             "-File", str(comun.APP_DIR / script)],
                            creationflags=0x08000000, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def _propiedades_ventana(hwnd: int, pares) -> bool:
    """Escribe en la ventana sus datos para la barra de tareas (Windows): identificador de la app y cómo
    volver a abrirla. Así «Anclar a la barra de tareas» funciona desde la ventana abierta aunque Windows no
    encuentre el acceso. pares = [(pid, texto | None)]; None borra la propiedad."""
    import ctypes
    import uuid
    from ctypes import wintypes

    class GUID(ctypes.Structure):
        _fields_ = [("Data1", ctypes.c_uint32), ("Data2", ctypes.c_uint16), ("Data3", ctypes.c_uint16),
                    ("Data4", ctypes.c_ubyte * 8)]

    def guid(texto):
        u = uuid.UUID(texto)
        g = GUID(u.fields[0], u.fields[1], u.fields[2])
        g.Data4[:] = list(u.bytes[8:])
        return g

    class PROPERTYKEY(ctypes.Structure):
        _fields_ = [("fmtid", GUID), ("pid", ctypes.c_uint32)]

    class PROPVARIANT(ctypes.Structure):
        _fields_ = [("vt", ctypes.c_ushort), ("r1", ctypes.c_ushort), ("r2", ctypes.c_ushort),
                    ("r3", ctypes.c_ushort), ("p", ctypes.c_void_p), ("p2", ctypes.c_void_p)]

    pps = ctypes.c_void_p()
    iid = guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")               # IPropertyStore
    hr = ctypes.windll.shell32.SHGetPropertyStoreForWindow(wintypes.HWND(hwnd), ctypes.byref(iid),
                                                           ctypes.byref(pps))
    if hr != 0 or not pps:
        return False
    tabla = ctypes.cast(ctypes.cast(pps, ctypes.POINTER(ctypes.c_void_p))[0], ctypes.POINTER(ctypes.c_void_p))
    set_value = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, ctypes.POINTER(PROPERTYKEY),
                                   ctypes.POINTER(PROPVARIANT))(tabla[6])
    commit = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p)(tabla[7])
    release = ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)(tabla[2])
    buffers = []
    try:
        for pid, texto in pares:
            k = PROPERTYKEY(guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid)   # System.AppUserModel.*
            v = PROPVARIANT()
            if texto is not None:
                b = ctypes.create_unicode_buffer(texto)
                buffers.append(b)
                v.vt, v.p = 31, ctypes.cast(b, ctypes.c_void_p).value                  # VT_LPWSTR
            set_value(pps, ctypes.byref(k), ctypes.byref(v))
        commit(pps)
        return True
    finally:
        release(pps)


def _datos_barra_tareas():
    """(pid, valor) de System.AppUserModel: RelaunchCommand=2, RelaunchIconResource=3,
    RelaunchDisplayNameResource=4 e ID=5 (el identificador va al final)."""
    pyw = comun.RAIZ / ".venv" / "Scripts" / "pythonw.exe"
    ico = comun.APP_DIR / "recursos" / "delgrow.ico"
    return [(2, f'"{pyw}" "{comun.APP_DIR / "panel.py"}"'), (3, f"{ico},0"), (4, "Monitoreo SAT DelGrow"),
            (5, AUMID)]


def _asegurar_instalacion():
    """Si la carpeta del programa cambió de lugar (o es la primera vez), en segundo plano vuelve a apuntar
    las tareas programadas de Windows y los accesos del panel a la ubicación actual. Regresa True si lanzó
    la revisión completa."""
    if os.name != "nt":
        return False
    try:
        primera = (comun.APP_DIR / "recursos" / "instalacion.ok").read_text(encoding="utf-8-sig").splitlines()[0]
    except (OSError, IndexError):
        primera = ""
    try:
        if primera.strip().rstrip("\\").lower() != str(comun.RAIZ).rstrip("\\").lower():
            _powershell("revisar_instalacion.ps1")
            return True
        pyw = comun.RAIZ / ".venv" / "Scripts" / "pythonw.exe"
        marca = (comun.APP_DIR / "recursos" / "accesos.ok").read_text(encoding="ascii", errors="ignore") \
            if (comun.APP_DIR / "recursos" / "accesos.ok").exists() else ""
        if not marca.lower().startswith(f"v2.1|{pyw}|".lower()):
            _powershell("acceso_directo.ps1")
    except Exception:
        pass
    return False


def _registrar_error(tipo, valor, tb):
    """Cualquier falla del panel queda en _Sistema\\Bitácora\\panel_errores.log y se avisa en pantalla."""
    import traceback
    texto = "".join(traceback.format_exception(tipo, valor, tb))
    try:
        R = rutas.Rutas(comun.carpeta_salida(comun.cargar_config()))
        R.bitacora.mkdir(parents=True, exist_ok=True)
        with open(R.bitacora / "panel_errores.log", "a", encoding="utf-8") as f:
            f.write(f"--- {datetime.now():%d/%m/%Y %H:%M:%S}\n{texto}\n")
    except Exception:
        pass
    try:
        from tkinter import messagebox
        messagebox.showerror("Monitoreo SAT · error del panel",
                             f"{valor}\n\nQuedó anotado en SAT Diario\\_Sistema\\Bitácora\\panel_errores.log")
    except Exception:
        pass


def main():
    import tkinter as tk
    sys.excepthook = _registrar_error
    _identificar_app()
    try:                                   # nitidez en pantallas con escala (Windows)
        import ctypes
        ctypes.windll.shcore.SetProcessDpiAwareness(1)
    except Exception:
        pass
    revisando = _asegurar_instalacion()
    try:                                   # acomodo v2.0 antes de mostrar nada (si no hay corrida en curso)
        import organizar
        salida = comun.carpeta_salida(comun.cargar_config())
        if not rutas.candado_activo(rutas.Rutas(salida)):
            organizar.migrar(salida)
    except Exception:
        pass
    raiz = tk.Tk()
    raiz.report_callback_exception = _registrar_error
    Panel(raiz, revisando=revisando)
    if os.name == "nt":
        def _ventana():
            try:
                return int(raiz.wm_frame(), 16)
            except Exception:
                return 0

        def _anclable():
            try:
                _propiedades_ventana(_ventana(), _datos_barra_tareas())
            except Exception:
                pass

        def _cerrar():
            try:                         # Windows pide borrar estos datos antes de cerrar la ventana
                _propiedades_ventana(_ventana(), [(pid, None) for pid, _ in reversed(_datos_barra_tareas())])
            except Exception:
                pass
            raiz.destroy()

        raiz.after(300, _anclable)
        raiz.protocol("WM_DELETE_WINDOW", _cerrar)
    raiz.mainloop()


if __name__ == "__main__":
    main()
