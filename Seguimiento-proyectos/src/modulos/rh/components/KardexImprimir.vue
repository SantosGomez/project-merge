<template>
  <q-btn
    color="primary"
    outline
    no-caps
    icon="download"
    label="Descargar PDF"
    class="control-touch boton-presionable"
    :loading="generando"
    :disable="generando"
    @click="descargar"
  />

  <!-- La hoja solo existe mientras se genera. Oculta en pantalla: html2pdf la clona sin este contenedor. -->
  <div v-if="generando" class="kardex-imprimir__oculto" aria-hidden="true">
    <div ref="hojaPdf" class="kardex-hoja">
      <header class="kardex-hoja__encabezado">
        <img
          src="logos/PNG/DELGROW_LOGO-OF.png"
          alt="DelGrow Business Solutions"
          class="kardex-hoja__logo"
        />
        <h2 class="kardex-hoja__titulo">Kardex de vacaciones</h2>
      </header>
      <p class="kardex-hoja__persona">{{ datos.nombre }}</p>
      <p class="kardex-hoja__datos">
        Fecha de ingreso: {{ datos.ingreso }} · Antigüedad: {{ datos.antiguedad }} · Al
        {{ datos.al }} · Emitido el {{ datos.emision }}
      </p>

      <!-- Una tabla por hoja: html2pdf dibuja todo seguido y no repite el `thead` por su cuenta. -->
      <table
        v-for="(filas, hoja) in datos.hojas"
        :key="hoja"
        class="kardex-hoja__tabla"
        :class="{ 'kardex-hoja__continuacion': hoja > 0 }"
      >
        <thead>
          <tr>
            <th
              v-for="columna in COLUMNAS_KARDEX"
              :key="columna.name"
              :class="`kardex-hoja__col--${columna.name}`"
              :style="{ textAlign: columna.align }"
            >
              {{ columna.label }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="fila in filas" :key="fila.clave">
            <td
              v-for="columna in COLUMNAS_KARDEX"
              :key="columna.name"
              :style="{ textAlign: columna.align }"
            >
              {{ fila[columna.field] }}
              <span v-if="columna.name === 'concepto' && fila.detalle" class="kardex-hoja__detalle">
                {{ fila.detalle }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      <div class="kardex-hoja__bloque">
        <dl class="kardex-hoja__totales">
          <div v-for="total in datos.totales" :key="total.etiqueta">
            <dt>{{ total.etiqueta }}</dt>
            <dd>{{ total.valor }}</dd>
          </div>
        </dl>
        <p v-if="datos.adelantados" class="kardex-hoja__nota">{{ datos.adelantados }}</p>
      </div>

      <div class="kardex-hoja__bloque">
        <h3 class="kardex-hoja__subtitulo">Informativo</h3>
        <dl class="kardex-hoja__totales">
          <div v-for="cifra in datos.informativos" :key="cifra.etiqueta">
            <dt>{{ cifra.etiqueta }}</dt>
            <dd>{{ cifra.valor }}</dd>
          </div>
        </dl>
        <p class="kardex-hoja__nota">{{ NOTA_INFORMATIVOS }}</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { nextTick, ref } from 'vue'
import { useQuasar } from 'quasar'
// Importación estática: con la dinámica el servidor de desarrollo de Vite devolvía HTML.
import html2pdf from 'html2pdf.js'

import {
  COLUMNAS_KARDEX,
  NOTA_INFORMATIVOS,
  datosDelKardexImpreso,
  nombreDelArchivoDeKardex,
} from '../logica/kardex.js'

/*
 * «Descargar PDF» del kardex (rebanada 165): carta vertical con los datos ya leídos, sin otra consulta. Un historial
 * largo pasa a más hojas, cada una con el encabezado de la tabla y sin cortar renglones.
 */
const props = defineProps({
  /** Kardex como lo devuelve la API, con fecha de ingreso. */
  kardex: { type: Object, required: true },
})

const $q = useQuasar()
const hojaPdf = ref(null)
const generando = ref(false)
const datos = ref(null)

const descargar = async () => {
  if (generando.value) return
  generando.value = true
  try {
    datos.value = datosDelKardexImpreso(props.kardex)
    const archivo = nombreDelArchivoDeKardex(props.kardex)
    await nextTick()
    // Sin fuentes ni logo cargados el PDF saldría incompleto.
    await document.fonts?.ready?.catch(() => {})
    await hojaPdf.value
      .querySelector('img')
      ?.decode?.()
      .catch(() => {})
    await html2pdf()
      .from(hojaPdf.value)
      .set({
        margin: [8, 8, 8, 8],
        filename: archivo,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: 'white' },
        jsPDF: { unit: 'mm', format: 'letter', orientation: 'portrait' },
        pagebreak: {
          mode: ['css', 'legacy'],
          before: '.kardex-hoja__continuacion',
          avoid: ['tr', '.kardex-hoja__bloque'],
        },
      })
      .save()
  } catch (error) {
    console.error('Error al generar el PDF del kardex:', error)
    $q.notify({
      type: 'negative',
      message: 'No se pudo generar el PDF del kardex. Vuelve a intentarlo en unos segundos.',
      timeout: 6000,
    })
  } finally {
    generando.value = false
  }
}
</script>

<style scoped>
.kardex-imprimir__oculto {
  display: none;
}

/* Colores y fuente van en la hoja: el clon de html2pdf no hereda del diálogo. */
.kardex-hoja {
  box-sizing: border-box;
  width: 100%;
  padding: 0 4mm;
  background: var(--dg-superficie);
  color: var(--dg-texto);
  font-family: 'Matter', 'Roboto', sans-serif;
  overflow-wrap: anywhere;
}

.kardex-hoja__encabezado {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 2mm;
  padding-bottom: 3mm;
  border-bottom: 1px solid var(--dg-borde);
  margin-bottom: 3mm;
}

/* Proporción real del PNG (1600x600): html2canvas no soporta `object-fit` y lo deformaría. */
.kardex-hoja__logo {
  width: 40mm;
  height: 15mm;
  margin-left: -5mm;
}

.kardex-hoja__titulo {
  margin: 0;
  font-family: inherit;
  font-size: 16pt;
  font-weight: 700;
  line-height: 1.2;
}

.kardex-hoja__persona {
  margin: 0;
  font-size: 12pt;
  font-weight: 700;
}

.kardex-hoja__datos {
  margin: 1mm 0 3mm;
  font-size: 9pt;
  color: var(--dg-texto-secundario);
}

.kardex-hoja__tabla {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 8.5pt;
  line-height: 1.2;
}

/* Alto fijo: de él depende cuántos renglones caben por hoja (`logica/kardex.js`). */
.kardex-hoja__tabla tr {
  height: 9mm;
}

.kardex-hoja__tabla th,
.kardex-hoja__tabla td {
  padding: 0.5mm 1mm;
  border-bottom: 1px solid var(--dg-borde);
  vertical-align: middle;
}

.kardex-hoja__tabla th {
  border-bottom-color: var(--dg-texto);
  font-weight: 700;
}

/* Separa la vigencia (a la izquierda) del saldo (a la derecha). */
.kardex-hoja__tabla th:last-child,
.kardex-hoja__tabla td:last-child {
  padding-left: 5mm;
}

.kardex-hoja__col--concepto {
  width: 30%;
}

.kardex-hoja__col--inicio,
.kardex-hoja__col--fin,
.kardex-hoja__col--vigencia {
  width: 14%;
}

.kardex-hoja__col--tomadas,
.kardex-hoja__col--conDerecho,
.kardex-hoja__col--saldo {
  width: 9.33%;
}

.kardex-hoja__detalle {
  display: block;
  font-size: 7.5pt;
  color: var(--dg-texto-secundario);
}

.kardex-hoja__totales {
  display: flex;
  flex-wrap: wrap;
  gap: 2mm 10mm;
  margin: 4mm 0 0;
}

.kardex-hoja__totales dt {
  color: var(--dg-texto-tenue);
  font-size: 8.5pt;
  font-weight: 700;
}

.kardex-hoja__totales dd {
  margin: 0;
  font-size: 12pt;
  font-weight: 700;
}

.kardex-hoja__subtitulo {
  margin: 5mm 0 0;
  font-family: inherit;
  font-size: 10pt;
  font-weight: 700;
  line-height: 1.3;
}

.kardex-hoja__nota {
  margin: 2mm 0 0;
  color: var(--dg-texto-secundario);
  font-size: 9pt;
}
</style>
