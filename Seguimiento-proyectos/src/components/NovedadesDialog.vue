<template>
  <q-dialog
    :model-value="modelValue"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="novedades-titulo"
    @update:model-value="(valor) => emit('update:modelValue', valor)"
    @hide="emit('cerrado')"
  >
    <q-card class="novedades-dialogo">
      <q-card-section class="novedades-dialogo__cabecera">
        <q-icon name="campaign" size="28px" color="primary" aria-hidden="true" />
        <div>
          <h2 id="novedades-titulo" class="novedades-dialogo__titulo">Novedades del sistema</h2>
          <p class="novedades-dialogo__subtitulo">Esto es lo nuevo en lo que tú usas.</p>
        </div>
      </q-card-section>

      <q-separator />

      <q-card-section class="novedades-dialogo__cuerpo">
        <section
          v-for="version in versiones"
          :key="version.version"
          class="novedades-version"
          :aria-labelledby="`novedades-version-${version.version}`"
        >
          <div class="novedades-version__encabezado">
            <q-chip
              dense
              color="primary"
              text-color="white"
              class="novedades-version__chip"
              :label="`Versión ${version.version}`"
            />
            <span class="novedades-version__fecha">{{ fechaLegible(version.fecha) }}</span>
          </div>
          <h3 :id="`novedades-version-${version.version}`" class="novedades-version__titulo">
            {{ version.titulo }}
          </h3>

          <div v-for="grupo in version.grupos" :key="grupo.modulo" class="novedades-grupo">
            <h4 class="novedades-grupo__titulo">
              <q-icon :name="ICONO_DE_GRUPO[grupo.modulo]" size="18px" aria-hidden="true" />
              {{ grupo.etiqueta }}
            </h4>
            <q-list class="novedades-grupo__lista">
              <q-item v-for="item in grupo.items" :key="item.titulo" class="novedades-item">
                <q-item-section>
                  <q-item-label class="novedades-item__titulo">{{ item.titulo }}</q-item-label>
                  <q-item-label caption class="novedades-item__descripcion">{{
                    item.descripcion
                  }}</q-item-label>
                </q-item-section>
              </q-item>
            </q-list>
          </div>
        </section>
      </q-card-section>

      <q-separator />

      <q-card-actions align="right">
        <q-btn
          v-close-popup
          autofocus
          color="primary"
          no-caps
          label="Entendido"
          class="control-touch boton-presionable"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
// Diálogo de novedades: solo pinta lo que recibe (ya filtrado por módulo y permisos en utils/novedades.js).
// Lo abre el aviso al entrar (NovedadesAlEntrar.vue) o el botón «Novedades» de «Mi perfil».
defineProps({
  modelValue: { type: Boolean, default: false },
  /** Resultado de `novedadesParaMostrar`: versiones con sus grupos de novedades. */
  versiones: { type: Array, default: () => [] },
})

const emit = defineEmits(['update:modelValue', 'cerrado'])

const ICONO_DE_GRUPO = {
  general: 'groups',
  seguimiento: 'assignment',
  documentos: 'description',
  sat: 'verified_user',
  rh: 'event_available',
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

// 'AAAA-MM-DD' → '16 de diciembre de 2026' sin pasar por Date (evita el desfase de un día por UTC).
const fechaLegible = (iso) => {
  const [anio, mes, dia] = String(iso).split('-').map(Number)
  return MESES[mes - 1] ? `${dia} de ${MESES[mes - 1]} de ${anio}` : ''
}
</script>

<style scoped>
.novedades-dialogo {
  width: 560px;
  max-width: 92vw;
}

.novedades-dialogo__cabecera {
  display: flex;
  align-items: center;
  gap: 12px;
}

.novedades-dialogo__titulo {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1.3;
}

.novedades-dialogo__subtitulo {
  margin: 2px 0 0;
  color: var(--dg-texto-secundario);
  line-height: 1.4;
}

.novedades-dialogo__cuerpo {
  max-height: 60vh;
  overflow-y: auto;
}

.novedades-version + .novedades-version {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--dg-borde-menu);
}

.novedades-version__encabezado {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.novedades-version__chip {
  margin: 0;
}

.novedades-version__fecha {
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
}

.novedades-version__titulo {
  margin: 8px 0 4px;
  color: var(--dg-texto);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.3;
}

.novedades-grupo {
  margin-top: 12px;
}

.novedades-grupo__titulo {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.novedades-item {
  padding-left: 0;
  padding-right: 0;
}

.novedades-item__titulo {
  color: var(--dg-texto);
  font-weight: 600;
}

.novedades-item__descripcion {
  white-space: normal;
  color: var(--dg-texto-secundario);
  font-size: 0.9rem;
  line-height: 1.45;
}
</style>
