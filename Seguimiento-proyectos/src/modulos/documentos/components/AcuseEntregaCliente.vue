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
          <h1 class="titulo-monument">Acuse de entrega al cliente</h1>
          <p class="subtitulo">Grupo DCA — Entrega de trabajo terminado</p>
        </header>

        <section class="banda-folio">
          <div class="bloque-folio">
            <span class="etiqueta">Folio:</span>
            <strong class="valor-folio">{{ acuseData.folio || '—' }}</strong>
          </div>
          <div class="bloque-fecha">
            <span class="etiqueta">Fecha y hora de entrega:</span>
            <strong class="valor-fecha">{{ formatearFechaHora(acuseData.fechaEntrega) }}</strong>
          </div>
        </section>

        <section class="datos-acuse">
          <div class="fila-dato">
            <span class="label-dato">Cliente:</span>
            <span class="valor-dato">{{ acuseData.cliente || '—' }}</span>
          </div>
          <div class="fila-dato">
            <span class="label-dato">Asunto:</span>
            <span class="valor-dato">{{ acuseData.asunto || '—' }}</span>
          </div>
          <div class="fila-dato">
            <span class="label-dato">Periodo:</span>
            <span class="valor-dato">{{ acuseData.periodo || '—' }}</span>
          </div>
          <div class="fila-dato">
            <span class="label-dato">Contador que hizo el trabajo:</span>
            <span class="valor-dato">{{ acuseData.contador || '—' }}</span>
          </div>
          <div class="fila-dato">
            <span class="label-dato">Fecha de recepción:</span>
            <span class="valor-dato">{{ formatearFechaHora(acuseData.fechaRecepcion) }}</span>
          </div>
          <div class="fila-dato">
            <span class="label-dato">Entregó (recepción):</span>
            <span class="valor-dato">{{ acuseData.entregadoPor || '—' }}</span>
          </div>
        </section>

        <section class="seccion-firmas">
          <h2 class="titulo-firmas">Firmas de conformidad</h2>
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
                <strong>Firma de quien recibe</strong><br />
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
                <strong>Firma de quien entrega</strong><br />
                <span>{{ acuseData.entregadoPor || 'Recepción DCA' }}</span>
              </div>
            </div>
          </div>
        </section>

        <aside class="nota-acuse">
          <strong>Nota:</strong> Este acuse confirma que el cliente recibió el trabajo terminado
          descrito arriba, con el contador y las fechas indicadas.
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
/* Mismo diseño institucional que `AcuseImprimir.vue`: paleta `$primary` / `$secondary`. */

.zona-impresion {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 190mm;
  background-color: #ffffff;
  color: $primary;
  font-family: 'Matter', 'Roboto', sans-serif;
}

.pagina-acuse {
  box-sizing: border-box;
  width: 100%;
  padding: 10mm 8mm;
  background-color: #ffffff;
  /* Van aquí y no solo en la zona: el clon de html2pdf no hereda de ella. */
  color: $primary;
  font-family: 'Matter', 'Roboto', sans-serif;
}

.encabezado-acuse {
  background-color: $primary;
  color: #ffffff;
  padding: 7mm 6mm;
  border-radius: 4px 4px 0 0;
}

.titulo-monument {
  font-family: 'MonumentExtended', sans-serif;
  font-weight: 700;
  font-size: 18pt;
  line-height: 1.15;
  margin: 0 0 3mm 0;
  color: #ffffff;
}

.subtitulo {
  font-family: 'Matter', 'Roboto', sans-serif;
  font-size: 9pt;
  margin: 0;
  color: #ffffff;
}

.banda-folio {
  background-color: $secondary;
  color: $secondary-black;
  padding: 5mm 6mm;
  border-radius: 0 0 4px 4px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 7mm;
}

.bloque-folio,
.bloque-fecha {
  display: flex;
  flex-direction: column;
}

.etiqueta {
  font-size: 7.5pt;
  color: $secondary-black;
}

.valor-folio,
.valor-fecha {
  font-size: 12pt;
  font-weight: 700;
  color: $secondary-black;
  line-height: 1.2;
}

.datos-acuse {
  border-top: 1.5pt solid $primary;
  border-bottom: 0.5pt solid $secondary-white;
  padding: 3mm 0;
}

.fila-dato {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding: 1.5mm 0;
  border-bottom: 0.5pt solid $secondary-white-alternative;
}

.fila-dato:last-child {
  border-bottom: none;
}

.label-dato {
  flex: 1 1 auto;
  font-size: 9.5pt;
  font-weight: 500;
  color: $primary;
}

.valor-dato {
  flex: 0 0 55%;
  font-size: 9.5pt;
  font-weight: 600;
  color: $secondary-black;
  text-align: right;
}

.seccion-firmas {
  margin-top: 6mm;
}

.titulo-firmas {
  font-family: 'Matter', 'Roboto', sans-serif;
  font-size: 11pt;
  font-weight: 700;
  margin: 0 0 3mm 0;
  color: $primary;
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
  border: 0.75pt solid $secondary-white;
  border-radius: 4px;
  background-color: #ffffff;
  padding: 4mm 2mm;
  min-height: 26mm;
}

.imagen-firma {
  display: block;
  max-width: 100%;
  max-height: 18mm;
  margin: 0 auto;
  object-fit: contain;
}

.sin-firma {
  height: 18mm;
  line-height: 18mm;
  font-size: 9pt;
  color: $primary;
}

.pie-firma {
  margin-top: 2mm;
  font-size: 8pt;
  line-height: 1.35;
  color: $primary;
}

.nota-acuse {
  margin-top: 7mm;
  padding: 3mm 4mm;
  background-color: $secondary-white-alternative;
  color: $primary;
  font-size: 8pt;
  line-height: 1.35;
  border-radius: 4px;
}
</style>
