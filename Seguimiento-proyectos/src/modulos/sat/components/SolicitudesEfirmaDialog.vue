<template>
  <q-dialog
    :model-value="modelValue"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    transition-duration="220"
    aria-labelledby="solicitudes-efirma-titulo"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <q-card class="solicitudes-efirma">
      <q-card-section class="solicitudes-efirma__encabezado">
        <div>
          <h2 id="solicitudes-efirma-titulo" class="solicitudes-efirma__titulo">{{ titulo }}</h2>
          <p class="text-dg-texto-secundario q-ma-none">
            La e.firma que subes se cifra en tu navegador, la registra en unos minutos el equipo que
            descarga del SAT y, al registrarse, se descarga sola.
          </p>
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

      <q-card-section v-if="solicitudes.length === 0" class="text-dg-texto-secundario">
        {{
          cargando
            ? 'Cargando las solicitudes…'
            : error ||
              'Todavía no has subido ninguna e.firma. Cuando subas una, aquí verás si ya se registró.'
        }}
      </q-card-section>
      <q-list v-else separator class="solicitudes-efirma__lista">
        <q-item
          v-for="solicitud in solicitudes"
          :key="solicitud.id"
          class="solicitudes-efirma__solicitud"
        >
          <q-item-section>
            <q-item-label class="text-weight-bold solicitudes-efirma__solicitud-cliente">
              <span class="solicitudes-efirma__solicitud-rfc">{{ solicitud.rfc }}</span>
              <span v-if="solicitud.nombre_cliente" class="text-weight-regular">
                · {{ solicitud.nombre_cliente }}
              </span>
            </q-item-label>
            <q-item-label caption class="tabular-nums">
              Subida el {{ fechaSolicitud(solicitud.creado_en) }}
              <span v-if="mostrarAutor && solicitud.subido_por">
                por {{ solicitud.subido_por }}
              </span>
            </q-item-label>
            <div class="solicitudes-efirma__solicitud-estado">
              <q-chip
                dense
                square
                :class="claseEtiquetaSolicitud(solicitud)"
                class="solicitudes-efirma__solicitud-chip"
              >
                <q-icon
                  :name="etiquetaSolicitud(solicitud).icono"
                  size="14px"
                  class="q-mr-xs"
                  aria-hidden="true"
                />
                {{ etiquetaSolicitud(solicitud).texto }}
              </q-chip>
            </div>
          </q-item-section>
          <q-item-section v-if="esPendiente(solicitud) && puedeCancelar" side>
            <q-btn
              flat
              no-caps
              color="dg-error"
              icon="cancel"
              label="Cancelar solicitud"
              class="control-touch boton-presionable"
              @click="emit('cancelar', solicitud)"
            />
          </q-item-section>
        </q-item>
      </q-list>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { esPendiente, etiquetaSolicitud, fechaSolicitud } from '../logica/solicitudesEfirma.js'

defineOptions({ name: 'SolicitudesEfirmaDialog' })

defineProps({
  modelValue: { type: Boolean, default: false },
  titulo: { type: String, required: true },
  solicitudes: { type: Array, default: () => [] },
  cargando: { type: Boolean, default: false },
  error: { type: String, default: '' },
  puedeCancelar: { type: Boolean, default: false },
  mostrarAutor: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'cancelar'])

const CLASE_SOLICITUD = Object.freeze({
  exito: 'bg-dg-exito-fondo text-dg-exito',
  aviso: 'bg-dg-aviso-fondo text-dg-aviso-texto',
  error: 'bg-dg-error-fondo text-dg-error',
})
const claseEtiquetaSolicitud = (solicitud) => CLASE_SOLICITUD[etiquetaSolicitud(solicitud).color]
</script>

<style scoped>
.solicitudes-efirma {
  display: flex;
  flex-direction: column;
  width: 720px;
  max-width: 96vw;
  max-height: 85vh;
  border-radius: 12px;
}

.solicitudes-efirma__encabezado {
  display: flex;
  flex-shrink: 0;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.solicitudes-efirma__titulo {
  margin: 0 0 4px;
  font-size: 1.2rem;
  font-weight: 700;
  line-height: 1.3;
  color: var(--dg-texto);
}

.solicitudes-efirma__lista {
  min-height: 0;
  overflow-y: auto;
}

.solicitudes-efirma__solicitud {
  flex-wrap: wrap;
  gap: 8px;
}

/* El RFC va entero (nunca se parte); solo el nombre del cliente puede saltar de línea. */
.solicitudes-efirma__solicitud-cliente {
  overflow-wrap: break-word;
}

.solicitudes-efirma__solicitud-rfc {
  white-space: nowrap;
}

/* En celular el botón baja debajo del contenido en vez de quitarle ancho. */
@media (max-width: 599px) {
  .solicitudes-efirma__solicitud {
    flex-direction: column;
    align-items: stretch;
  }

  .solicitudes-efirma__solicitud > .q-item__section--side {
    padding-left: 0;
    align-items: flex-start;
  }
}

.solicitudes-efirma__solicitud-estado {
  margin-top: 4px;
}

/* El texto del error puede ser largo: el chip se ajusta en varias líneas en vez de desbordar. */
.solicitudes-efirma__solicitud-chip {
  height: auto;
  max-width: 100%;
  margin: 0;
  padding-block: 4px;
}

.solicitudes-efirma__solicitud-chip :deep(.q-chip__content) {
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
