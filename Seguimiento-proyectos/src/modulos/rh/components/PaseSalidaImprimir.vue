<template>
  <q-btn
    flat
    no-caps
    icon="visibility"
    label="Ver pase"
    color="primary"
    class="boton-tonal control-touch boton-presionable"
    @click="abrir"
  />

  <q-dialog
    v-model="abierto"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-label="Pase de salida"
  >
    <q-card class="pase-dialogo">
      <q-card-section class="pase-dialogo__cuerpo">
        <div v-if="cargando" class="pase-dialogo__estado" role="status">
          <q-spinner color="primary" size="32px" aria-hidden="true" />
          <span>Cargando el pase…</span>
        </div>
        <div v-else-if="errorDeCarga" class="pase-dialogo__estado" role="alert">
          <p class="error-banner">{{ errorDeCarga }}</p>
          <q-btn
            flat
            no-caps
            icon="refresh"
            label="Reintentar"
            color="primary"
            class="boton-tonal control-touch boton-presionable"
            @click="cargar"
          />
        </div>
        <div v-else-if="datos" ref="hoja" class="pase">
          <header class="pase__encabezado">
            <img
              src="logos/PNG/DELGROW_LOGO-OF.png"
              alt="DelGrow Business Solutions"
              class="pase__logo"
            />
            <h2 class="pase__titulo">Pase de salida</h2>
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
            <h3>Motivo</h3>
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
            <h3>Descripción</h3>
            <p class="pase__texto">{{ datos.descripcion }}</p>
          </section>

          <section v-if="datos.reposicion" class="pase__seccion">
            <h3>Reposición de horas</h3>
            <p class="pase__texto">
              Fecha: {{ datos.reposicion.fecha }} · Horario: {{ datos.reposicion.horario }} · Total:
              {{ datos.reposicion.total }}
            </p>
          </section>

          <div class="pase__firmas">
            <div v-for="firma in datos.firmas" :key="firma.titulo" class="pase__firma">
              <div class="pase__espacio">
                <img
                  v-if="firma.imagen"
                  :src="firma.imagen"
                  :alt="`Firma: ${firma.titulo}`"
                  class="pase__trazo"
                />
              </div>
              <div class="pase__linea" />
              <p class="pase__firma-titulo">{{ firma.titulo }}</p>
              <p class="pase__constancia">{{ firma.constancia }}</p>
            </div>
          </div>
        </div>
      </q-card-section>

      <q-card-actions align="right">
        <q-btn
          flat
          no-caps
          label="Cerrar"
          class="boton-tonal control-touch boton-presionable"
          @click="abierto = false"
        />
        <q-btn
          color="primary"
          no-caps
          unelevated
          icon="download"
          label="Descargar"
          class="boton-moderno control-touch boton-presionable"
          :loading="generando"
          :disable="!datos || generando"
          @click="descargar"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useQuasar } from 'quasar'
// Importación estática: con la dinámica el servidor de desarrollo de Vite devolvía HTML.
import html2pdf from 'html2pdf.js'

import { datosDelPase } from '../logica/pase.js'
import { obtenerPase } from '../../../services/rhService.js'

/*
 * Botón «Ver pase» de un permiso aprobado (rebanadas 156 y 161): muestra el pase guardado, con sus firmas, en el
 * orden del formato en papel, y lo descarga en PDF tamaño carta. Las firmas se piden solo al abrirlo.
 */
const props = defineProps({
  /** Solicitud como la devuelve la API. */
  solicitud: { type: Object, required: true },
})

const $q = useQuasar()
const hoja = ref(null)
const generando = ref(false)
const abierto = ref(false)
const cargando = ref(false)
const errorDeCarga = ref('')
const pase = ref(null)
const datos = computed(() => (pase.value ? datosDelPase(pase.value) : null))

const cargar = async () => {
  if (cargando.value) return
  cargando.value = true
  errorDeCarga.value = ''
  try {
    pase.value = await obtenerPase(props.solicitud.id)
  } catch (error) {
    errorDeCarga.value = error?.mensaje ?? 'No se pudo cargar el pase. Intenta de nuevo.'
  } finally {
    cargando.value = false
  }
}

const abrir = () => {
  pase.value = null
  abierto.value = true
  cargar()
}

const descargar = async () => {
  if (generando.value) return
  generando.value = true
  try {
    // Sin fuentes, logo ni firmas cargados el PDF saldría incompleto.
    await document.fonts?.ready?.catch(() => {})
    await Promise.all(
      [...hoja.value.querySelectorAll('img')].map((img) => img.decode?.().catch(() => {})),
    )
    // html2pdf clona la hoja con el ancho de la carta, así que la pantalla del celular no cambia el PDF.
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
.pase-dialogo {
  width: 100%;
  max-width: 820px;
  min-width: 0;
}

.pase-dialogo__cuerpo {
  max-height: 70vh;
  overflow-y: auto;
  padding: 0;
}

.pase-dialogo__estado {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 32px 16px;
  color: var(--dg-texto-secundario);
  text-align: center;
}

/*
 * Colores y fuente van en la hoja: el clon de html2pdf no hereda del diálogo. Sin consultas de medios: las rejillas
 * se acomodan solas, en celular a una columna y en la carta del PDF a dos (datos) y tres (firmas).
 */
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
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 2mm;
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
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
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
.pase__seccion h3 {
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
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
  gap: 6mm;
  margin-top: 6mm;
  text-align: center;
}

.pase__espacio {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  height: 20mm;
}

/* Sin `object-fit` (html2canvas no lo soporta): con los dos tamaños en automático y topes, guarda su proporción. */
.pase__trazo {
  max-width: 100%;
  max-height: 20mm;
  width: auto;
  height: auto;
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
  font-size: 9pt;
}
</style>
