<template>
  <q-btn
    flat
    no-caps
    icon="download"
    label="Descargar pase"
    color="primary"
    class="boton-tonal control-touch boton-presionable"
    :loading="generando"
    :disable="generando"
    @click="descargar"
  />

  <!--
    Hoja del pase: solo existe mientras se genera. Vive fuera de pantalla (no con `display: none`,
    porque html2canvas necesita que tenga tamaño) y en `body` para que nada la recorte.
  -->
  <Teleport v-if="generando" to="body">
    <div class="pase-zona" aria-hidden="true">
      <div ref="hoja" class="pase">
        <header class="pase__encabezado">
          <img
            ref="logo"
            src="logos/PNG/DELGROW_LOGO-OF.png"
            alt="DelGrow Business Solutions"
            class="pase__logo"
          />
          <h1 class="pase__titulo">Pase de salida</h1>
        </header>

        <dl class="pase__datos">
          <div class="pase__dato pase__dato--ancho">
            <dt>Nombre</dt>
            <dd>{{ datos.nombre }}</dd>
          </div>
          <div class="pase__dato">
            <dt>Fecha</dt>
            <dd>{{ datos.fecha }}</dd>
          </div>
          <div class="pase__dato">
            <dt>Área</dt>
            <dd>{{ datos.area }}</dd>
          </div>
          <div class="pase__dato">
            <dt>Hora de salida</dt>
            <dd>{{ datos.horaSalida }}</dd>
          </div>
          <div class="pase__dato">
            <dt>Hora de retorno</dt>
            <dd>{{ datos.horaRetorno }}</dd>
          </div>
          <div class="pase__dato pase__dato--ancho">
            <dt>Tiempo de ausencia</dt>
            <dd>{{ datos.tiempoAusencia }}</dd>
          </div>
        </dl>

        <section class="pase__seccion">
          <h2>Motivo</h2>
          <ul class="pase__motivos">
            <li
              v-for="motivo in datos.motivos"
              :key="motivo.etiqueta"
              :class="{ 'pase__motivo--elegido': motivo.elegido }"
            >
              <span class="pase__casilla">{{ motivo.elegido ? 'X' : '' }}</span>
              {{ motivo.etiqueta }}
            </li>
          </ul>
        </section>

        <section class="pase__seccion">
          <h2>Descripción</h2>
          <p class="pase__texto">{{ datos.descripcion }}</p>
        </section>

        <section v-if="datos.reposicion" class="pase__seccion">
          <h2>Reposición de horas</h2>
          <p class="pase__texto">
            Fecha: {{ datos.reposicion.fecha }} · Horario: {{ datos.reposicion.horario }} · Total:
            {{ datos.reposicion.total }}
          </p>
        </section>

        <div class="pase__firmas">
          <div v-for="firma in datos.firmas" :key="firma.titulo" class="pase__firma">
            <div class="pase__linea" />
            <p class="pase__firma-titulo">{{ firma.titulo }}</p>
            <p class="pase__constancia">{{ firma.constancia }}</p>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import { useQuasar } from 'quasar'
// Importación estática: con la dinámica el servidor de desarrollo de Vite devolvía HTML.
import html2pdf from 'html2pdf.js'

import { datosDelPase } from '../logica/pase.js'

/*
 * Botón «Descargar pase» de un permiso aprobado (rebanada 156): pinta el pase con el orden del formato en
 * papel y lo descarga en PDF tamaño carta.
 */
const props = defineProps({
  /** Solicitud como la devuelve la API. */
  solicitud: { type: Object, required: true },
})

const $q = useQuasar()
const hoja = ref(null)
const logo = ref(null)
const generando = ref(false)
const datos = computed(() => datosDelPase(props.solicitud))

const descargar = async () => {
  if (generando.value) return
  generando.value = true
  try {
    await nextTick()
    // Sin fuentes ni logo cargados el PDF saldría incompleto.
    await document.fonts?.ready?.catch(() => {})
    await logo.value?.decode?.().catch(() => {})
    // La hoja interior y no la zona: html2pdf clona lo que recibe y la zona está fuera de pantalla.
    await html2pdf()
      .from(hoja.value)
      .set({
        margin: [8, 8, 8, 8],
        filename: `pase-de-salida-${props.solicitud.id}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: 'white' },
        jsPDF: { unit: 'mm', format: 'letter', orientation: 'portrait' },
      })
      .save()
  } catch (error) {
    console.error('Error al generar el pase de salida:', error)
    $q.notify({
      type: 'negative',
      message: 'No se pudo generar el pase de salida. Vuelve a intentarlo en unos segundos.',
      timeout: 6000,
    })
  } finally {
    generando.value = false
  }
}
</script>

<style scoped>
.pase-zona {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 190mm;
}

/* Colores y fuente van en la hoja: el clon de html2pdf no hereda de la zona. */
.pase {
  box-sizing: border-box;
  width: 100%;
  padding: 8mm 6mm;
  background: var(--dg-superficie);
  color: var(--dg-texto);
  font-family: 'Matter', 'Roboto', sans-serif;
  overflow-wrap: anywhere;
}

.pase__encabezado {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 4mm;
  border-bottom: 1px solid var(--dg-borde);
  margin-bottom: 6mm;
}

/* Proporción real del PNG (1600x600): html2canvas no soporta `object-fit` y lo deformaría. */
.pase__logo {
  width: 40mm;
  height: 15mm;
  margin-left: -5mm;
}

.pase__titulo {
  margin: 0;
  font-family: inherit;
  font-size: 16pt;
  font-weight: 700;
  line-height: 1.2;
}

.pase__datos {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4mm 6mm;
  margin: 0 0 6mm;
}

.pase__dato {
  border-bottom: 1px solid var(--dg-borde-fuerte);
  padding-bottom: 1mm;
}

.pase__dato--ancho {
  grid-column: 1 / -1;
}

.pase__dato dt,
.pase__seccion h2 {
  margin: 0 0 1mm;
  color: var(--dg-texto-tenue);
  font-family: inherit;
  font-size: 8.5pt;
  font-weight: 700;
  line-height: 1.3;
}

.pase__dato dd {
  margin: 0;
  font-size: 11pt;
}

.pase__seccion {
  margin-bottom: 6mm;
}

.pase__motivos {
  display: flex;
  flex-wrap: wrap;
  gap: 2mm 8mm;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 11pt;
}

.pase__motivos li {
  display: flex;
  align-items: center;
  gap: 2mm;
}

.pase__motivo--elegido {
  font-weight: 700;
}

.pase__casilla {
  display: inline-block;
  width: 5mm;
  height: 5mm;
  border: 1px solid var(--dg-texto);
  text-align: center;
  font-size: 10pt;
  line-height: 4.5mm;
}

.pase__texto {
  margin: 0;
  font-size: 11pt;
  white-space: pre-line;
}

.pase__firmas {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 6mm;
  margin-top: 20mm;
  text-align: center;
}

.pase__linea {
  border-bottom: 1px solid var(--dg-texto);
  margin-bottom: 2mm;
}

.pase__firma-titulo {
  margin: 0;
  font-size: 9.5pt;
  font-weight: 700;
}

.pase__constancia {
  margin: 1mm 0 0;
  color: var(--dg-texto-secundario);
  font-size: 8pt;
}
</style>
