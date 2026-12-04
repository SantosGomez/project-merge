<template>
  <!--
    Hoja del acuse de entrega al cliente: se construye a partir de `acuseData` (lo que devolvió
    el servidor más las firmas recién dibujadas) y se convierte en PDF con html2pdf.js.
    Vive fuera de pantalla (`left: -10000px`) pero no con `display: none`, porque html2canvas
    necesita que el elemento tenga tamaño real. Va en el body para que ningún `overflow` del
    `q-dialog` la recorte.
  -->
  <Teleport to="body">
    <div class="zona-impresion" aria-hidden="true">
      <div ref="paginaAcuse" class="pagina-acuse">
        <header class="encabezado-acuse">
          <div class="sello-encabezado" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
              <path
                d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z"
              />
            </svg>
          </div>
          <div>
            <h1 class="titulo-acuse">Acuse de entrega al cliente</h1>
            <p class="subtitulo">Grupo DCA — Entrega de trabajo terminado</p>
          </div>
        </header>

        <section class="banda-folio">
          <div class="bloque-folio">
            <span class="etiqueta">Folio</span>
            <strong class="valor-folio cifras-acuse">{{ acuseData.folio || '—' }}</strong>
          </div>
          <div class="bloque-fecha">
            <span class="etiqueta">Fecha y hora de entrega</span>
            <strong class="valor-fecha cifras-acuse">{{
              formatearFechaHora(acuseData.fechaEntrega)
            }}</strong>
          </div>
        </section>

        <section class="seccion-acuse">
          <h2 class="titulo-seccion">Documento</h2>
          <div class="rejilla-acuse">
            <div class="campo-acuse">
              <span class="label-dato">Asunto</span>
              <span class="valor-dato">{{ acuseData.asunto || '—' }}</span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Periodo</span>
              <span class="valor-dato">{{ acuseData.periodo || '—' }}</span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Contador que hizo el trabajo</span>
              <span class="valor-dato">{{ acuseData.contador || '—' }}</span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Fecha de recepción</span>
              <span class="valor-dato cifras-acuse">{{
                formatearFechaHora(acuseData.fechaRecepcion)
              }}</span>
            </div>
          </div>
        </section>

        <div class="separador-acuse" />

        <section class="seccion-acuse">
          <h2 class="titulo-seccion">Entrega al cliente</h2>
          <div class="rejilla-acuse">
            <div class="campo-acuse">
              <span class="label-dato">Cliente</span>
              <span class="valor-dato">{{ acuseData.cliente || '—' }}</span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Recibió</span>
              <span class="valor-dato">{{ acuseData.recibe || '—' }}</span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Entregó (recepción)</span>
              <span class="valor-dato">{{ acuseData.entregadoPor || '—' }}</span>
            </div>
          </div>
        </section>

        <div class="separador-acuse" />

        <section class="seccion-firmas">
          <h2 class="titulo-seccion">Firmas de conformidad</h2>
          <div class="bloques-firmas">
            <div class="bloque-firma">
              <div class="marco-firma">
                <img
                  v-if="acuseData.firmaClienteUrl"
                  :src="acuseData.firmaClienteUrl"
                  alt="Firma de quien recoge el trabajo"
                  class="imagen-firma"
                />
                <div v-else class="sin-firma">Sin firma dibujada</div>
              </div>
              <div class="pie-firma">
                <strong class="rol-firma">Firma de quien recibe</strong><br />
                <span>{{ acuseData.recibe || 'Cliente' }}</span>
              </div>
            </div>
            <div class="bloque-firma">
              <div class="marco-firma">
                <img
                  v-if="acuseData.firmaRecepcionUrl"
                  :src="acuseData.firmaRecepcionUrl"
                  alt="Firma de recepción"
                  class="imagen-firma"
                />
                <div v-else class="sin-firma">Sin firma dibujada</div>
              </div>
              <div class="pie-firma">
                <strong class="rol-firma">Firma de quien entrega</strong><br />
                <span>{{ acuseData.entregadoPor || 'Recepción DCA' }}</span>
              </div>
            </div>
          </div>
        </section>

        <aside class="nota-acuse">
          Este acuse confirma que el cliente recibió el trabajo terminado descrito arriba, con el
          contador y las fechas indicadas.
        </aside>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref } from 'vue'
import html2pdf from 'html2pdf.js'

const props = defineProps({
  acuseData: {
    type: Object,
    default: () => ({}),
  },
})

// Hoja interior que html2pdf convierte en PDF (no la zona de fuera de pantalla: su clon
// conservaba `left: -10000px` y el PDF salía en blanco).
const paginaAcuse = ref(null)

const fmtFechaHora = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

// Los datos del servidor llegan como `AAAA-MM-DD HH:mm:ss` o con `T`: se normaliza para que
// `new Date` lo lea en hora local en cualquier navegador.
const formatearFechaHora = (valor) => {
  if (!valor) return '—'
  const fecha = new Date(String(valor).replace(' ', 'T'))
  if (Number.isNaN(fecha.getTime())) return '—'
  return fmtFechaHora.format(fecha)
}

const opcionesPdf = () => ({
  margin: [8, 8, 8, 8],
  filename: `acuse-entrega-${props.acuseData.folio || 'dca'}.pdf`,
  image: { type: 'jpeg', quality: 0.98 },
  html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
  jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
})

/**
 * Genera el PDF del acuse como Blob, para guardarlo en la carpeta del cliente y para
 * descargarlo. Lanza si la hoja todavía no existe: quien llama decide qué avisar.
 */
const generarPdf = async () => {
  if (!paginaAcuse.value) throw new Error('El acuse todavía no está listo para generarse.')
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready.catch(() => {})
  }
  return html2pdf().from(paginaAcuse.value).set(opcionesPdf()).outputPdf('blob')
}

defineExpose({ generarPdf })
</script>

<style lang="scss" scoped>
/* Mismo diseño claro que `AcuseImprimir.vue` (paleta `--dg-*`). */

.zona-impresion {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 190mm;
  background-color: #ffffff;
  color: var(--dg-texto);
  font-family: 'Matter', 'Roboto', sans-serif;
}

.pagina-acuse {
  box-sizing: border-box;
  width: 100%;
  padding: 10mm 9mm;
  background-color: #ffffff;
  /* Van aquí y no solo en la zona: el clon de html2pdf no hereda de ella. */
  color: var(--dg-texto);
  font-family: 'Matter', 'Roboto', sans-serif;
}

.encabezado-acuse {
  display: flex;
  align-items: center;
  gap: 3.5mm;
  padding-bottom: 4.5mm;
  border-bottom: 1px solid var(--dg-borde);
  margin-bottom: 5mm;
}

.sello-encabezado {
  width: 10mm;
  height: 10mm;
  border-radius: 50%;
  background-color: var(--dg-fondo-seleccion);
  color: var(--dg-acento);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.titulo-acuse {
  font-family: 'Matter', 'Roboto', sans-serif;
  font-weight: 700;
  font-size: 14pt;
  line-height: 1.2;
  margin: 0;
  color: var(--dg-texto);
}

.subtitulo {
  font-family: 'Matter', 'Roboto', sans-serif;
  font-size: 8.5pt;
  margin: 0.5mm 0 0 0;
  color: var(--dg-texto-tenue);
}

.banda-folio {
  background-color: var(--dg-fondo-seleccion);
  border: 1px solid var(--dg-acento);
  border-radius: 8px;
  padding: 3.5mm 4.5mm;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6mm;
}

.bloque-folio,
.bloque-fecha {
  display: flex;
  flex-direction: column;
}

.bloque-fecha {
  text-align: right;
}

.etiqueta {
  font-size: 7.5pt;
  color: var(--dg-texto-tenue);
}

.valor-folio {
  font-size: 13pt;
  font-weight: 700;
  color: var(--dg-acento);
  line-height: 1.25;
}

.valor-fecha {
  font-size: 10pt;
  font-weight: 700;
  color: var(--dg-texto);
  line-height: 1.25;
}

.cifras-acuse {
  font-variant-numeric: tabular-nums;
}

.seccion-acuse {
  margin-bottom: 4.5mm;
}

.titulo-seccion {
  font-family: 'Matter', 'Roboto', sans-serif;
  font-size: 8.5pt;
  font-weight: 700;
  color: var(--dg-texto-tenue);
  margin: 0 0 3mm 0;
}

.rejilla-acuse {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3.5mm 5mm;
}

.campo-acuse {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.label-dato {
  font-size: 7.5pt;
  color: var(--dg-texto-tenue);
  margin-bottom: 0.5mm;
}

.valor-dato {
  font-size: 9.5pt;
  font-weight: 600;
  color: var(--dg-texto);
  overflow-wrap: anywhere;
}

.separador-acuse {
  border-top: 1px solid var(--dg-borde);
  margin: 4.5mm 0;
}

.seccion-firmas {
  margin-top: 2mm;
}

.bloques-firmas {
  display: flex;
  gap: 8mm;
  justify-content: space-between;
}

.bloque-firma {
  flex: 1 1 48%;
  text-align: center;
}

.marco-firma {
  border-bottom: 1px solid var(--dg-borde-fuerte);
  padding: 2mm;
  min-height: 20mm;
}

.imagen-firma {
  display: block;
  max-width: 100%;
  max-height: 17mm;
  margin: 0 auto;
  object-fit: contain;
}

.sin-firma {
  height: 17mm;
  line-height: 17mm;
  font-size: 8.5pt;
  color: var(--dg-texto-tenue);
}

.pie-firma {
  margin-top: 2mm;
  font-size: 8pt;
  line-height: 1.35;
  color: var(--dg-texto-tenue);
}

.rol-firma {
  color: var(--dg-texto);
}

.nota-acuse {
  margin-top: 6mm;
  padding-top: 3mm;
  border-top: 1px solid var(--dg-borde);
  color: var(--dg-texto-tenue);
  font-size: 8pt;
  line-height: 1.4;
}
</style>
