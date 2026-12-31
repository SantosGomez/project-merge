<template>
  <q-dialog
    :model-value="modelValue"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="repse-detalle-titulo"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <q-card v-if="cliente" class="repse-detalle">
      <q-card-section class="repse-detalle__encabezado">
        <div class="repse-detalle__titulo-texto">
          <h2 id="repse-detalle-titulo" class="repse-detalle__titulo">{{ cliente.nombre }}</h2>
          <div class="text-dg-texto-secundario">{{ cliente.rfc || 'Sin RFC' }}</div>
        </div>
        <q-btn
          v-close-popup
          flat
          round
          dense
          icon="close"
          aria-label="Cerrar"
          class="control-touch"
        />
      </q-card-section>

      <q-separator />

      <q-card-section v-if="cliente.requiere === true">
        <h3 class="repse-detalle__subtitulo repse-detalle__subtitulo--primero">REPSE</h3>
        <q-chip dense square :class="claseRepse(cliente)" class="q-ml-none">{{
          etiquetaRepse(cliente)
        }}</q-chip>
        <p v-if="!cliente.consultadoEn" class="q-mt-sm q-mb-none text-dg-texto-secundario">
          {{
            cliente.consultable
              ? 'Este cliente todavía no se ha consultado en el padrón.'
              : 'Captura un RFC válido y no genérico para poder consultarlo.'
          }}
        </p>
        <dl v-else class="repse-detalle__datos">
          <div v-for="dato in datos" :key="dato.etiqueta">
            <dt>{{ dato.etiqueta }}</dt>
            <dd>{{ dato.valor }}</dd>
          </div>
        </dl>
        <p v-if="textoErrorPortal(cliente)" class="q-mt-sm q-mb-none text-dg-error">
          {{ textoErrorPortal(cliente) }}
        </p>
        <p
          v-if="vencimientoRepse(cliente)?.estimada"
          class="q-mt-sm q-mb-none text-dg-texto-secundario"
        >
          El padrón no trae el vencimiento: se calculó sumando tres años a la fecha de registro.
          Confírmalo en el aviso de registro de la empresa.
        </p>
        <p
          v-if="estadoRepse(cliente) === 'periodo_cerrado'"
          class="q-mt-sm q-mb-none text-dg-error"
        >
          El periodo para renovar ya terminó. Si se renovó a tiempo, vuelve a consultar el padrón;
          si no, revísalo en el portal del REPSE.
        </p>
        <template v-if="cliente.servicios.length">
          <h4 class="repse-detalle__subtitulo">Servicios registrados</h4>
          <ul class="repse-detalle__servicios">
            <li v-for="(servicio, i) in cliente.servicios" :key="i">{{ servicio }}</li>
          </ul>
        </template>
      </q-card-section>

      <q-separator v-if="cliente.requiere === true" />

      <q-card-section>
        <h3 class="repse-detalle__subtitulo repse-detalle__subtitulo--primero">Opinión del IMSS</h3>
        <CeldaImss :cliente="cliente" con-motivo />
      </q-card-section>

      <q-card-actions v-if="cliente.requiere === true" align="right">
        <q-btn
          flat
          no-caps
          color="dg-acento"
          icon="open_in_new"
          label="Abrir el portal del REPSE"
          href="https://repse.stps.gob.mx/"
          target="_blank"
          rel="noopener noreferrer"
          class="control-touch boton-presionable"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed } from 'vue'
import CeldaImss from './CeldaImss.vue'
import {
  avisoEfirma,
  claseRepse,
  estadoRepse,
  etiquetaRepse,
  fechaRepse,
  origenPeriodo,
  periodoRepse,
  textoErrorPortal,
  vencimientoRepse,
  vigenciaRepse,
} from '../logica/estadoRepse.js'
import { textoEfirma } from '../logica/urgenciaSat.js'

defineOptions({ name: 'RepseDetalleDialog' })

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** Fila de la tabla (la versión actual del cliente). */
  cliente: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue'])

const datos = computed(() => {
  const c = props.cliente
  const periodo = periodoRepse(c)
  return [
    ['Folio', c.folio],
    ['Número de aviso', c.aviso],
    ['Razón social en el padrón', c.razonSocial],
    ['Entidad', c.entidad],
    ['Municipio', c.municipio],
    ['Fecha de registro', c.fechaRegistro && fechaRepse(c.fechaRegistro)],
    [
      'Periodo de renovación',
      periodo && `Del ${fechaRepse(periodo.inicio)} al ${fechaRepse(periodo.fin)}`,
    ],
    ['Origen del periodo', origenPeriodo(c)],
    ['Vence', c.resultado === 'vigente' && vigenciaRepse(c)],
    ['e.firma vence', [textoEfirma(c.efirmaDias), avisoEfirma(c)].filter(Boolean).join('. ')],
    ['Última consulta', fechaRepse(c.consultadoEn)],
  ]
    .filter(([, valor]) => valor)
    .map(([etiqueta, valor]) => ({ etiqueta, valor }))
})
</script>

<style scoped>
.repse-detalle {
  width: 560px;
  max-width: 100%;
  border-radius: 12px;
}

.repse-detalle__encabezado {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.repse-detalle__titulo-texto {
  min-width: 0;
  overflow-wrap: anywhere;
}

.repse-detalle__titulo {
  margin: 0;
  font-size: 1.2rem;
  font-weight: 700;
  line-height: 1.4;
  color: var(--dg-texto);
}

.repse-detalle__datos {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
  margin: 12px 0 0;
}

.repse-detalle__datos dt {
  font-size: 0.8125rem;
  color: var(--dg-texto-secundario);
}

.repse-detalle__datos dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.repse-detalle__subtitulo {
  margin: 16px 0 4px;
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.5;
}

.repse-detalle__subtitulo--primero {
  margin-top: 0;
}

.repse-detalle__servicios {
  max-height: 160px;
  margin: 0;
  padding-left: 20px;
  overflow-y: auto;
}
</style>
