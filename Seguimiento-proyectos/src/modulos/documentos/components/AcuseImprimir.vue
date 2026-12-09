<template>
  <q-btn
    icon="download"
    label="Descargar PDF"
    color="primary"
    no-caps
    unelevated
    class="control-touch boton-presionable"
    aria-label="Descargar el acuse de recepción en PDF"
    :loading="generando"
    :disable="generando"
    @click="imprimirPdf"
  />

  <!--
    Zona imprimible: se construye a partir de `acuseData` y se convierte en PDF
    con html2pdf.js. Vive fuera de pantalla (`left: -10000px`) pero **no** con
    `display: none`, porque html2canvas necesita que el elemento tenga tamaño
    real para dibujarlo.
  -->
  <Teleport to="body">
    <!--
      Zona imprimible teleported al body para evitar que cualquier `overflow`
      o transformación del `q-dialog` recorte el elemento al capturarlo con
      html2canvas.
    -->
    <div class="zona-impresion" aria-hidden="true">
      <div ref="paginaAcuse" class="pagina-acuse">
        <!-- Encabezado claro (mismo estilo que el diálogo de la app) -->
        <header class="encabezado-acuse">
          <img
            src="logos/PNG/DELGROW_LOGO-OF.png"
            alt="DelGrow Business Solutions"
            class="logo-acuse"
          />
          <div>
            <h1 class="titulo-acuse">Acuse de recepción</h1>
            <p class="subtitulo">Grupo Delgrow — Recepción de Documentación</p>
          </div>
        </header>

        <!-- Banda del folio y la fecha de recepción -->
        <section class="banda-folio">
          <div class="bloque-folio">
            <span class="etiqueta">Folio</span>
            <strong class="valor-folio cifras-acuse">{{
              acuseData.folios?.length > 1
                ? `${acuseData.folios.length} folios`
                : acuseData.folio || '—'
            }}</strong>
          </div>
          <div class="bloque-fecha">
            <span class="etiqueta">Fecha y hora</span>
            <strong class="valor-fecha cifras-acuse">{{
              formatearFechaHora(acuseData.fechaRecepcion)
            }}</strong>
          </div>
        </section>

        <!-- Datos del documento -->
        <section class="seccion-acuse">
          <h2 class="titulo-seccion">Documento</h2>
          <div class="rejilla-acuse">
            <div class="campo-acuse">
              <span class="label-dato">Asunto</span>
              <span class="valor-dato">{{ acuseData.asunto || '—' }}</span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Tipos de documento</span>
              <span class="valor-dato">{{
                (acuseData.tiposDocumento || []).join(', ') || '—'
              }}</span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Periodo</span>
              <span class="valor-dato">{{ acuseData.periodo || '—' }}</span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Departamento</span>
              <span class="valor-dato">{{ acuseData.departamento || '—' }}</span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Prioridad</span>
              <span class="valor-dato">
                <span class="chip-prioridad" :class="clasePrioridad(acuseData.prioridad)">
                  {{ etiquetaDePrioridad(acuseData.prioridad) || '—' }}
                </span>
              </span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Archivos</span>
              <span class="valor-dato">
                {{
                  acuseData.archivos === undefined || acuseData.archivos === null
                    ? '—'
                    : acuseData.archivos + ' archivo(s)'
                }}
              </span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Fecha límite de atención</span>
              <span class="valor-dato cifras-acuse">{{
                formatearFecha(acuseData.fechaLimite)
              }}</span>
            </div>
          </div>
        </section>

        <div class="separador-acuse" />

        <section class="seccion-acuse">
          <h2 class="titulo-seccion">Entrega</h2>
          <div class="rejilla-acuse">
            <div class="campo-acuse">
              <span class="label-dato">{{ acuseData.grupo ? 'Grupo' : 'Cliente' }}</span>
              <span class="valor-dato">{{ acuseData.grupo || acuseData.cliente || '—' }}</span>
            </div>
            <div v-if="acuseData.grupo && !(acuseData.folios?.length > 1)" class="campo-acuse">
              <span class="label-dato">Empresa principal</span>
              <span class="valor-dato">{{ acuseData.cliente || '—' }}</span>
            </div>
            <div v-if="acuseData.folios?.length > 1" class="campo-acuse campo-acuse--ancho">
              <span class="label-dato">Folio de cada empresa</span>
              <span class="valor-dato valor-dato--lineas">{{
                acuseData.folios.map((f) => `${f.folio} — ${f.cliente}`).join('\n')
              }}</span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Empresa</span>
              <span class="valor-dato">{{ acuseData.empresa || '—' }}</span>
            </div>
            <div class="campo-acuse">
              <span class="label-dato">Vía de entrega</span>
              <span class="valor-dato">{{ acuseData.viaEntrega || '—' }}</span>
            </div>
            <div v-if="acuseData.numCarpetas" class="campo-acuse">
              <span class="label-dato">Carpetas que se dejan</span>
              <span class="valor-dato">{{ acuseData.numCarpetas }}</span>
            </div>
            <div v-if="acuseData.observaciones" class="campo-acuse campo-acuse--ancho">
              <span class="label-dato">Observaciones</span>
              <span class="valor-dato valor-dato--lineas">{{ acuseData.observaciones }}</span>
            </div>
          </div>
        </section>

        <div class="separador-acuse" />

        <!-- Firmas registradas -->
        <section class="seccion-firmas">
          <h2 class="titulo-seccion">Firmas de conformidad</h2>
          <div class="bloques-firmas">
            <div class="bloque-firma">
              <div class="marco-firma">
                <img
                  v-if="acuseData.firmaClienteUrl"
                  :src="acuseData.firmaClienteUrl"
                  alt="Firma del cliente registrada"
                  class="imagen-firma"
                />
                <div v-else class="sin-firma">Sin firma dibujada</div>
              </div>
              <div class="pie-firma">
                <strong class="rol-firma">Entregó</strong><br />
                <span>{{ acuseData.grupo || acuseData.cliente || 'Cliente' }}</span>
              </div>
            </div>
            <div class="bloque-firma">
              <div class="marco-firma">
                <img
                  v-if="acuseData.firmaRecepcionUrl"
                  :src="acuseData.firmaRecepcionUrl"
                  alt="Firma del usuario recepcionista registrada"
                  class="imagen-firma"
                />
                <div v-else class="sin-firma">Sin firma dibujada</div>
              </div>
              <div class="pie-firma">
                <strong class="rol-firma">Recibió</strong><br />
                <span>{{ acuseData.empresa || 'Recepción Delgrow' }}</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Nota al pie -->
        <aside class="nota-acuse">
          Este acuse confirma que el Grupo Delgrow recibió la documentación para su revisión
          contable.
        </aside>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref } from 'vue'
import { useQuasar } from 'quasar'
import { formatearFecha } from '@/modulos/documentos/composables/fechas.js'
import { etiquetaDePrioridad } from '@/modulos/documentos/composables/etiquetaPrioridad.js'
import html2pdf from 'html2pdf.js'

const clasePrioridad = (valor) => {
  const clave = String(valor || '').toUpperCase()
  if (clave === 'URGENTE') return 'chip-prioridad--urgente'
  if (clave === 'ALTA') return 'chip-prioridad--alta'
  if (clave === 'MEDIA') return 'chip-prioridad--media'
  return 'chip-prioridad--baja'
}

const props = defineProps({
  acuseData: {
    type: Object,
    default: () => ({}),
  },
})

/**
 * Hoja del acuse que html2pdf convierte en PDF. Es la hoja interior y no la zona
 * `.zona-impresion`: html2pdf clona lo que recibe dentro de su propio contenedor,
 * y el clon de la zona conservaba su `left: -10000px`, así que el PDF salía en
 * blanco.
 */
const paginaAcuse = ref(null)

// Formato de fecha y hora en local. `fechas.js` solo formatea fechas de solo
// día (`AAAA-MM-DD`); la fecha y hora de recepción es un valor completo, así que
// aquí va su propio `Intl.DateTimeFormat`, como en las demás vistas.
const LOCALE = 'es-MX'
const fmtFechaHora = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const formatearFechaHora = (valor) => {
  if (!valor) return '—'
  const fecha = new Date(valor)
  if (Number.isNaN(fecha.getTime())) return '—'
  return fmtFechaHora.format(fecha)
}

/** Configuración del PDF, la misma para imprimirlo y para guardarlo. */
const opcionesPdf = () => ({
  margin: [8, 8, 8, 8],
  filename: `acuse-${props.acuseData.folio || 'dca'}.pdf`,
  image: { type: 'jpeg', quality: 0.98 },
  html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
  jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
})

/** Espera a que las fuentes estén cargadas para que el PDF no salga con otra tipografía. */
const esperarFuentes = async () => {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready.catch(() => {})
  }
}

/**
 * Genera el PDF del acuse y lo descarga.
 *
 * `html2pdf.js` se importa de forma **estática**: con import dinámico
 * (`await import('html2pdf.js')`) el dev server de Vite lo servía como
 * `/node_modules/.vite/deps/html2pdf.js` y devolvía HTML en lugar de un
 * módulo JS, así que `modulo.default` quedaba `undefined` y la generación
 * moría antes de `.from()`. El import estático lo resuelve el optimizador de
 * dependencias de Vite tanto en dev como en build.
 *
 * La bandera `generando` evita que dos clics seguidos disparen dos
 * descargas del mismo acuse.
 */
const generando = ref(false)

const $q = useQuasar()
// Antes un fallo al generar el PDF solo quedaba en la consola y el botón no hacía nada.
const avisarFallo = () =>
  $q.notify({
    type: 'negative',
    message: 'No se pudo generar el PDF del acuse. Vuelve a intentarlo en unos segundos.',
  })

const imprimirPdf = async () => {
  if (generando.value) return
  generando.value = true
  try {
    if (!paginaAcuse.value) {
      console.error('No se encontró la hoja del acuse')
      avisarFallo()
      return
    }
    await esperarFuentes()
    await html2pdf().from(paginaAcuse.value).set(opcionesPdf()).save()
  } catch (e) {
    console.error('Error al generar el PDF del acuse:', e)
    avisarFallo()
  } finally {
    generando.value = false
  }
}

/**
 * Genera el PDF del acuse como Blob, para guardarlo en la carpeta del cliente.
 * Lanza si la hoja todavía no existe: quien llama decide qué avisar.
 */
const generarPdf = async () => {
  if (!paginaAcuse.value) throw new Error('El acuse todavía no está listo para generarse.')
  await esperarFuentes()
  return html2pdf().from(paginaAcuse.value).set(opcionesPdf()).outputPdf('blob')
}

defineExpose({ generarPdf })
</script>

<style lang="scss" scoped>
/* Diseño claro del acuse impreso, alineado al diálogo de la app (paleta `--dg-*`). */

.zona-impresion {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 190mm;
  background-color: #ffffff;
  color: var(--dg-texto);
  font-family: 'Matter', 'Roboto', sans-serif;
  /* z-index oculto eliminado: podría hacer que html2canvas lo capture vacío. */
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

/* El PNG trae margen blanco alrededor: se recorta con `cover` y se alinea a la izquierda. */
.logo-acuse {
  width: 40mm;
  height: 12mm;
  margin-left: -5mm;
  object-fit: cover;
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

/* Lista de folios por empresa: una por renglón y a todo el ancho de la rejilla */
.campo-acuse--ancho {
  grid-column: 1 / -1;
}

.valor-dato--lineas {
  white-space: pre-line;
}

.chip-prioridad {
  display: inline-block;
  font-size: 8pt;
  font-weight: 700;
  padding: 0.8mm 2.5mm;
  border-radius: 999px;
}

.chip-prioridad--urgente {
  background-color: var(--dg-error-fondo);
  color: var(--dg-error);
}

.chip-prioridad--alta {
  background-color: var(--dg-importante-fondo);
  color: var(--dg-importante-texto);
}

.chip-prioridad--media {
  background-color: var(--dg-fondo-seleccion);
  color: var(--dg-acento);
}

.chip-prioridad--baja {
  background-color: var(--dg-fondo-suave);
  color: var(--dg-texto-tenue);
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
