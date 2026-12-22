<template>
  <div class="modulos-fondo" aria-hidden="true"></div>
  <!--
    Sesión cerrada por inactividad, vencimiento o un 401: se muestra la misma pantalla que en el
    resto de la app. Sin ella, las tarjetas quedarían apagadas y el saludo sin nombre.
  -->
  <div v-if="session.sesionCaducada" class="modulos-page">
    <AvisoSesionCaducada />
  </div>
  <main v-else class="modulos-page">
    <!--
      Va primero en el DOM para que el orden del teclado siga al visual en el celular, donde los
      botones están en las esquinas de arriba («Ajustes» a la izquierda, «Cerrar sesión» a la
      derecha). En tableta y escritorio `order` los baja al final, como antes.
    -->
    <div class="modulos-page__acciones">
      <q-btn
        v-if="veAjustes"
        unelevated
        no-caps
        type="button"
        class="boton-ajustes"
        aria-label="Ajustes"
        @click="abrirAjustes"
      >
        <span class="boton-ajustes__icono" aria-hidden="true">
          <q-icon name="settings" size="20px" />
        </span>
        <span class="boton-ajustes__texto">Ajustes</span>
        <q-tooltip>Usuarios y clientes del despacho</q-tooltip>
      </q-btn>
      <q-btn
        unelevated
        no-caps
        type="button"
        class="boton-cerrar-sesion"
        aria-label="Cerrar sesión"
        :loading="cerrando"
        @click="cerrarSesion"
      >
        <span class="boton-cerrar-sesion__icono" aria-hidden="true">
          <q-icon name="logout" size="20px" />
        </span>
        <span class="boton-cerrar-sesion__texto">Cerrar sesión</span>
      </q-btn>
    </div>

    <div class="modulos-page__encabezado">
      <div class="modulos-page__intro">
        <q-img
          class="modulos-page__logo"
          src="logos/PNG/DELGROW_LOGO-OF.png"
          alt="DelGrow Business Solutions"
          fit="contain"
          no-spinner
        />
        <h1 class="modulos-page__titulo">
          ¡Hola{{ session.nombreVisible ? `, ${session.nombreVisible}` : '' }}!
        </h1>
        <p class="modulos-page__lead">
          Elige el módulo con el que quieres trabajar hoy. Puedes cambiar de área en cualquier
          momento desde el menú.
        </p>
      </div>

      <RouterLink
        v-if="session.tienePerfil"
        class="tarjeta-perfil boton-presionable"
        :to="{ name: 'mi-perfil', query: { desde: 'modulos' } }"
        aria-label="Ir a mi perfil"
      >
        <span class="tarjeta-perfil__avatar" aria-hidden="true">
          <q-icon name="person" class="tarjeta-perfil__icono" />
        </span>
        <span class="tarjeta-perfil__info">
          <span class="tarjeta-perfil__nombre">{{ nombrePerfil }}</span>
          <span v-if="rolPerfil" class="tarjeta-perfil__rol">{{ rolPerfil }}</span>
        </span>
        <span class="tarjeta-perfil__boton">Ver perfil</span>
      </RouterLink>
    </div>

    <div class="modulos-carrusel">
      <q-btn
        v-show="hayDesborde"
        flat
        round
        icon="chevron_left"
        color="primary"
        aria-label="Ver los módulos anteriores"
        class="modulos-carrusel__flecha control-touch boton-presionable"
        :disable="!puedeRetroceder"
        @click="desplazar(-1)"
      />
      <nav
        ref="pista"
        class="modulos-page__lista"
        aria-label="Módulos disponibles"
        @scroll.passive="actualizarFlechas"
      >
        <!-- Sin acceso la tarjeta se ve apagada pero sigue enfocable: al pulsarla avisa y no navega. -->
        <component
          :is="modulo.tieneAcceso ? RouterLink : 'button'"
          v-for="modulo in modulos"
          :key="modulo.clave"
          :to="modulo.tieneAcceso ? modulo.destino : undefined"
          :type="modulo.tieneAcceso ? undefined : 'button'"
          class="modulo-tarjeta boton-presionable"
          :class="{ 'modulo-tarjeta--sin-acceso': !modulo.tieneAcceso }"
          :aria-disabled="modulo.tieneAcceso ? undefined : 'true'"
          :aria-label="
            modulo.tieneAcceso
              ? `Entrar a ${modulo.nombre}${modulo.rol ? ` como ${modulo.rol}` : ''}`
              : `${modulo.nombre}: sin acceso. Pulsa para saber por qué.`
          "
          @click="modulo.tieneAcceso ? undefined : avisarSinAcceso(modulo)"
        >
          <div class="modulo-tarjeta__media">
            <q-img
              v-if="modulo.imagen"
              :src="modulo.imagen"
              alt=""
              fit="cover"
              no-spinner
              class="modulo-tarjeta__imagen"
            />
            <!-- Módulo sin foto: bloque de color con su icono. -->
            <div
              v-else
              class="modulo-tarjeta__imagen modulo-tarjeta__sin-imagen"
              aria-hidden="true"
            >
              <q-icon :name="modulo.icono" size="64px" />
            </div>
            <q-chip
              v-if="modulo.rol && modulo.tieneAcceso"
              dense
              color="primary"
              text-color="dg-texto-claro"
              class="modulo-tarjeta__rol"
            >
              {{ modulo.rol }}
            </q-chip>
          </div>

          <div class="modulo-tarjeta__cuerpo">
            <div class="modulo-tarjeta__textos">
              <div class="modulo-tarjeta__titulo-fila">
                <q-icon :name="modulo.icono" class="modulo-tarjeta__icono" aria-hidden="true" />
                <span class="modulo-tarjeta__nombre">{{ modulo.nombre }}</span>
              </div>
              <span class="modulo-tarjeta__descripcion">{{ modulo.descripcion }}</span>
            </div>

            <div class="modulo-tarjeta__pie" aria-hidden="true">
              <span class="modulo-tarjeta__accion">{{
                modulo.tieneAcceso ? 'Entrar al módulo' : 'Sin acceso'
              }}</span>
              <q-icon
                :name="modulo.tieneAcceso ? 'arrow_forward' : 'lock'"
                class="modulo-tarjeta__flecha"
              />
            </div>
          </div>
        </component>
      </nav>
      <q-btn
        v-show="hayDesborde"
        flat
        round
        icon="chevron_right"
        color="primary"
        aria-label="Ver los módulos siguientes"
        class="modulos-carrusel__flecha control-touch boton-presionable"
        :disable="!puedeAvanzar"
        @click="desplazar(1)"
      />
    </div>
  </main>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'
import { RouterLink, useRouter } from 'vue-router'
import AvisoSesionCaducada from '../components/AvisoSesionCaducada.vue'
import { useSessionStore } from '../stores/session.js'
import {
  DATOS_MODULO,
  MODULOS,
  RUTA_DOCUMENTOS,
  RUTA_RH,
  RUTA_SAT,
  mensajeSinAccesoModulo,
  puedeAbrirAjustes,
  rolRhDe,
  rutaPrincipalSeguimiento,
  tieneAccesoDocumentos,
  tieneAccesoRh,
  tieneAccesoSat,
  tieneAccesoSeguimiento,
} from '../utils/modulos.js'
import { formatearRol } from '../utils/formateadores.js'
import imgSeguimiento from '../assets/imagenes/organizacion-empresarial.jpg'
import imgDocumentos from '../assets/imagenes/recepcionDocs.jpg'
import imgSat from '../assets/imagenes/control-interno.jpg'
import imgRh from '../assets/imagenes/RH_module.jpg'

/*
 * Selector de módulo de la app unida (status-conta + Recepción de documentos). Toda cuenta llega
 * aquí al entrar; desde el menú se vuelve para cambiar de módulo. Todos los módulos se muestran
 * siempre: el que la cuenta no tiene queda apagado y avisa al pulsarlo. «Ajustes» (usuarios y
 * clientes) es un botón aparte, solo para administrador, sistemas y recepcionista.
 */
const $q = useQuasar()
const session = useSessionStore()
const router = useRouter()
const cerrando = ref(false)

const veAjustes = computed(() => puedeAbrirAjustes(session.rol, session))
const nombrePerfil = computed(() => session.nombreVisible || 'Tu cuenta')
const rolPerfil = computed(() => formatearRol(session.rol))

const modulos = computed(() => [
  {
    clave: MODULOS.seguimiento,
    ...DATOS_MODULO[MODULOS.seguimiento],
    tieneAcceso: tieneAccesoSeguimiento(session.modulos, session.rol, session.permisos),
    destino: rutaPrincipalSeguimiento(session),
    rol: formatearRol(session.rol),
    imagen: imgSeguimiento,
  },
  {
    clave: MODULOS.documentos,
    ...DATOS_MODULO[MODULOS.documentos],
    tieneAcceso: tieneAccesoDocumentos(session),
    destino: RUTA_DOCUMENTOS,
    rol: session.rolDocumentos,
    imagen: imgDocumentos,
  },
  {
    clave: MODULOS.sat,
    ...DATOS_MODULO[MODULOS.sat],
    tieneAcceso: tieneAccesoSat(session),
    destino: RUTA_SAT,
    rol: formatearRol(session.rol),
    imagen: imgSat,
  },
  // Recursos Humanos (139).
  {
    clave: MODULOS.rh,
    ...DATOS_MODULO[MODULOS.rh],
    tieneAcceso: tieneAccesoRh(session),
    destino: RUTA_RH,
    rol: rolRhDe(session.modulos),
    imagen: imgRh,
  },
])

/*
 * Carrusel: los módulos van en una sola fila que se desliza (dedo, rueda, teclado) o se mueve con las flechas.
 * Las flechas solo salen cuando no caben todos; cada clic avanza una tarjeta.
 */
const pista = ref(null)
const hayDesborde = ref(false)
const puedeRetroceder = ref(false)
const puedeAvanzar = ref(false)

const actualizarFlechas = () => {
  const el = pista.value
  if (!el) return
  hayDesborde.value = el.scrollWidth - el.clientWidth > 1
  puedeRetroceder.value = el.scrollLeft > 1
  puedeAvanzar.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}

const desplazar = (sentido) => {
  const el = pista.value
  const tarjeta = el?.querySelector('.modulo-tarjeta')
  if (!el || !tarjeta) return
  const separacion = parseFloat(getComputedStyle(el).columnGap) || 0
  const reducir = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollBy({
    left: sentido * (tarjeta.getBoundingClientRect().width + separacion),
    behavior: reducir ? 'auto' : 'smooth',
  })
}

let observador = null
onMounted(() => {
  actualizarFlechas()
  if (typeof ResizeObserver !== 'undefined' && pista.value) {
    observador = new ResizeObserver(actualizarFlechas)
    observador.observe(pista.value)
  }
})
onBeforeUnmount(() => observador?.disconnect())

const avisarSinAcceso = (modulo) => {
  $q.notify({ type: 'warning', message: mensajeSinAccesoModulo(modulo.nombre) })
}

const abrirAjustes = () => {
  router.push({ name: 'ajustes' })
}

const cerrarSesion = async () => {
  if (cerrando.value) return
  cerrando.value = true
  try {
    await session.cerrarSesionVoluntaria()
    await router.replace({ name: 'login' })
  } finally {
    cerrando.value = false
  }
}
</script>

<style scoped>
.modulos-fondo {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background-color: var(--dg-fondo-suave);
  background-image:
    radial-gradient(color-mix(in srgb, var(--q-primary) 12%, transparent) 1.5px, transparent 0),
    radial-gradient(
      circle at 18% 15%,
      color-mix(in srgb, var(--dg-acento) 14%, transparent) 0%,
      transparent 48%
    ),
    radial-gradient(
      circle at 85% 82%,
      color-mix(in srgb, var(--q-primary) 12%, transparent) 0%,
      transparent 52%
    );
  background-size:
    28px 28px,
    100% 100%,
    100% 100%;
  background-position:
    -5px -5px,
    0 0,
    0 0;
}

.modulos-page {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 1080px;
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.modulos-page__encabezado {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.modulos-page__intro {
  min-width: 0;
  text-align: center;
}

/*
 * Acceso rápido a «Mi perfil» para contador y auxiliar: toda la tarjeta es el enlace.
 * No sustituye al dock ni al menú lateral.
 */
.tarjeta-perfil {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 12px 16px;
  width: 100%;
  max-width: 340px;
  margin: 0 auto;
  padding: 18px;
  border: 1px solid var(--dg-borde);
  border-radius: 16px;
  background: var(--dg-superficie);
  box-shadow:
    inset 4px 4px 10px color-mix(in srgb, var(--dg-borde-fuerte) 50%, transparent),
    inset -4px -4px 10px var(--dg-superficie),
    var(--dg-sombra-tarjeta);
  color: var(--dg-texto);
  text-align: left;
  text-decoration: none;
  transition:
    transform 0.25s var(--dg-curva-salida),
    border-color 0.25s var(--dg-curva-salida),
    background-color 0.25s var(--dg-curva-salida),
    box-shadow 0.25s var(--dg-curva-salida);
}

.tarjeta-perfil:hover {
  transform: translateY(-4px) scale(1.015);
  border-color: var(--dg-acento);
  background: var(--dg-superficie);
  box-shadow:
    inset 4px 4px 10px color-mix(in srgb, var(--dg-borde-fuerte) 50%, transparent),
    inset -4px -4px 10px var(--dg-superficie),
    0 18px 36px color-mix(in srgb, var(--q-primary) 16%, transparent);
}

.tarjeta-perfil__avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border-radius: 30%;
  background: var(--dg-fondo-panel);
  color: var(--q-primary);
  font-size: 40px;
  box-shadow:
    -5px -5px 8px var(--dg-superficie),
    5px 5px 8px color-mix(in srgb, var(--dg-borde-fuerte) 70%, transparent);
  transition: transform 0.35s var(--dg-curva-salida);
}

.tarjeta-perfil:hover .tarjeta-perfil__avatar {
  transform: scale(1.04);
}

.tarjeta-perfil__info {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.tarjeta-perfil__nombre {
  color: var(--dg-texto);
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.tarjeta-perfil__rol {
  color: var(--dg-texto-secundario);
  font-size: 0.9rem;
}

.tarjeta-perfil__boton {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 44px;
  padding: 0 16px;
  border-radius: 12px;
  background: linear-gradient(120deg, var(--q-primary), var(--dg-acento));
  color: var(--dg-texto-claro);
  font-weight: 600;
}

.tarjeta-perfil:focus-visible {
  outline: 3px solid var(--dg-foco) !important;
  outline-offset: 2px;
}

/* Escritorio: fija en la esquina superior derecha de la pantalla y en horizontal. */
@media (min-width: 1200px) {
  .tarjeta-perfil {
    position: fixed;
    top: 24px;
    right: 24px;
    z-index: 2;
    flex-wrap: nowrap;
    justify-content: flex-start;
    width: auto;
    max-width: none;
    margin: 0;
    padding: 10px 12px;
    border-radius: 14px;
  }

  .tarjeta-perfil__avatar {
    width: 44px;
    height: 44px;
    font-size: 26px;
  }

  .tarjeta-perfil__info {
    flex: none;
    max-width: 220px;
  }

  .tarjeta-perfil__nombre {
    font-size: 0.95rem;
  }

  .tarjeta-perfil__rol {
    font-size: 0.8rem;
  }

  .tarjeta-perfil__boton {
    width: auto;
    min-height: 40px;
    font-size: 0.9rem;
  }
}

.modulos-page__logo {
  width: 316px;
  max-width: 100%;
  height: 106px;
  margin: 0 auto 16px;
}

.modulos-page__titulo {
  margin: 0;
  font-size: 1.75rem;
  line-height: 1.2;
  font-weight: 700;
  color: var(--dg-texto);
}

.modulos-page__lead {
  margin: 8px 0 0;
  color: var(--dg-texto-secundario);
}

.modulos-carrusel {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.modulos-carrusel__flecha {
  flex: 0 0 auto;
}

/* Una sola fila que se desliza; el relleno deja sitio a la elevación y la sombra de las tarjetas. */
.modulos-page__lista {
  display: flex;
  flex: 1 1 auto;
  gap: 18px;
  min-width: 0;
  /* Margen negativo y relleno iguales: la sombra de las tarjetas cabe dentro y no se recorta con un borde duro. */
  margin: -28px -24px -48px;
  padding: 28px 24px 48px;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scroll-padding-inline: 24px;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
}

.modulos-page__lista::-webkit-scrollbar {
  display: none;
}

.modulos-page__lista > .modulo-tarjeta {
  flex: 0 0 300px;
  width: auto;
  scroll-snap-align: start;
  /* El desenfoque de fondo dentro de una fila con scroll pinta un rectángulo; la tarjeta queda casi opaca. */
  backdrop-filter: none;
  background: color-mix(in srgb, var(--dg-superficie) 94%, transparent);
}

/* Celular: una tarjeta casi completa y el borde de la siguiente, para que se note que hay más; se desliza con el dedo. */
@media (max-width: 599px) {
  .modulos-carrusel__flecha {
    display: none;
  }

  /* La página tiene 16 px a los lados: con los 24 px de arriba la fila se saldría de la pantalla. */
  .modulos-page__lista {
    margin-inline: -16px;
    padding-inline: 16px;
    scroll-padding-inline: 16px;
  }

  .modulos-page__lista > .modulo-tarjeta {
    flex-basis: 82%;
  }
}

.modulo-tarjeta {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--dg-borde);
  border-radius: 18px;
  background: color-mix(in srgb, var(--dg-superficie) 82%, transparent);
  backdrop-filter: blur(10px);
  box-shadow: var(--dg-sombra-tarjeta);
  color: var(--dg-texto);
  text-decoration: none;
  transition:
    transform 0.25s var(--dg-curva-salida),
    border-color 0.25s var(--dg-curva-salida),
    background-color 0.25s var(--dg-curva-salida),
    box-shadow 0.25s var(--dg-curva-salida);
}

.modulo-tarjeta {
  /* La tarjeta sin acceso es un button: se le quitan los estilos del navegador. */
  width: 100%;
  padding: 0;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.modulo-tarjeta:hover {
  transform: translateY(-4px) scale(1.015);
  border-color: var(--dg-acento);
  background: var(--dg-superficie);
  box-shadow: 0 18px 36px color-mix(in srgb, var(--q-primary) 16%, transparent);
}

.modulo-tarjeta:focus-visible {
  outline: 3px solid var(--dg-foco);
  outline-offset: 2px;
}

.modulo-tarjeta--sin-acceso {
  background: color-mix(in srgb, var(--dg-fondo-panel) 82%, transparent);
  box-shadow: none;
  color: var(--dg-texto-secundario);
}

.modulo-tarjeta--sin-acceso:hover {
  transform: none;
  border-color: var(--dg-borde-fuerte);
  background: var(--dg-fondo-panel);
  box-shadow: none;
}

.modulo-tarjeta--sin-acceso .modulo-tarjeta__imagen {
  filter: grayscale(1);
  opacity: 0.55;
}

.modulo-tarjeta--sin-acceso:hover .modulo-tarjeta__imagen,
.modulo-tarjeta--sin-acceso:hover .modulo-tarjeta__flecha {
  transform: none;
}

.modulo-tarjeta--sin-acceso .modulo-tarjeta__icono,
.modulo-tarjeta--sin-acceso .modulo-tarjeta__pie {
  color: var(--dg-texto-secundario);
}

.modulo-tarjeta__media {
  position: relative;
  height: 156px;
  overflow: hidden;
  background: var(--dg-fondo-hover);
}

.modulo-tarjeta__imagen {
  width: 100%;
  height: 100%;
  transition: transform 0.35s var(--dg-curva-salida);
}

.modulo-tarjeta__sin-imagen {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--dg-texto-claro);
  background: linear-gradient(135deg, var(--q-primary), var(--dg-acento));
}

.modulo-tarjeta:hover .modulo-tarjeta__imagen {
  transform: scale(1.04);
}

.modulo-tarjeta__rol {
  position: absolute;
  top: 12px;
  right: 12px;
  margin: 0;
  font-weight: 600;
  box-shadow: var(--dg-sombra-tarjeta);
}

.modulo-tarjeta__cuerpo {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 18px;
  flex: 1;
  padding: 20px 22px 22px;
}

.modulo-tarjeta__textos {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}

.modulo-tarjeta__titulo-fila {
  display: flex;
  align-items: center;
  gap: 10px;
}

.modulo-tarjeta__icono {
  flex: none;
  font-size: 22px;
  color: var(--q-primary);
}

.modulo-tarjeta__nombre {
  font-size: 1.15rem;
  line-height: 1.25;
  font-weight: 700;
}

.modulo-tarjeta__descripcion {
  color: var(--dg-texto-secundario);
  font-size: 0.92rem;
  line-height: 1.45;
}

.modulo-tarjeta__pie {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 12px;
  border-top: 1px solid var(--dg-borde);
  color: var(--dg-acento);
  font-size: 0.9rem;
  font-weight: 600;
}

.modulo-tarjeta__flecha {
  font-size: 20px;
  transition: transform 0.25s var(--dg-curva-salida);
}

.modulo-tarjeta:hover .modulo-tarjeta__flecha {
  transform: translateX(4px);
}

/* En el DOM «Ajustes» va antes; `row-reverse` conserva el orden de siempre en pantalla. */
.modulos-page__acciones {
  order: 1;
  display: flex;
  flex-direction: row-reverse;
  justify-content: center;
}

.boton-cerrar-sesion {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  width: 45px;
  min-width: 45px;
  height: 45px;
  min-height: 45px;
  padding: 0;
  border: none;
  border-radius: 50%;
  overflow: hidden;
  background-color: var(--dg-error);
  color: var(--dg-texto-claro);
  box-shadow: var(--dg-sombra-tarjeta);
  transition:
    width 0.3s var(--dg-curva-salida),
    border-radius 0.3s var(--dg-curva-salida),
    background-color 0.2s var(--dg-curva-salida),
    transform 0.15s var(--dg-curva-salida);
}

.boton-cerrar-sesion :deep(.q-btn__content) {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  height: 100%;
  flex-wrap: nowrap;
}

.boton-cerrar-sesion__icono {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  flex-shrink: 0;
  transition:
    width 0.3s var(--dg-curva-salida),
    padding-left 0.3s var(--dg-curva-salida);
}

.boton-cerrar-sesion__texto {
  position: absolute;
  right: 0;
  width: 0;
  opacity: 0;
  white-space: nowrap;
  font-size: 0.92rem;
  font-weight: 600;
  color: var(--dg-texto-claro);
  transition:
    opacity 0.3s var(--dg-curva-salida),
    width 0.3s var(--dg-curva-salida),
    padding-right 0.3s var(--dg-curva-salida);
}

.boton-cerrar-sesion:hover,
.boton-cerrar-sesion:focus-visible {
  width: 168px;
  border-radius: 40px;
  background-color: var(--dg-error-oscuro);
}

.boton-cerrar-sesion:hover .boton-cerrar-sesion__icono,
.boton-cerrar-sesion:focus-visible .boton-cerrar-sesion__icono {
  width: 30%;
  padding-left: 14px;
}

.boton-cerrar-sesion:hover .boton-cerrar-sesion__texto,
.boton-cerrar-sesion:focus-visible .boton-cerrar-sesion__texto {
  opacity: 1;
  width: 70%;
  padding-right: 14px;
}

.boton-cerrar-sesion:active {
  transform: translate(2px, 2px);
}

@media (hover: none) {
  .boton-cerrar-sesion {
    width: 168px;
    border-radius: 40px;
  }

  .boton-cerrar-sesion__icono {
    width: 30%;
    padding-left: 14px;
  }

  .boton-cerrar-sesion__texto {
    opacity: 1;
    width: 70%;
    padding-right: 14px;
  }

  .boton-ajustes {
    width: 168px;
    border-radius: 40px;
  }

  .boton-ajustes__icono {
    width: 30%;
    padding-left: 14px;
  }

  .boton-ajustes__texto {
    opacity: 1;
    width: 70%;
    padding-right: 14px;
  }
}

/* «Ajustes» comparte la mecánica de «Cerrar sesión»: círculo que se expande al pasar el mouse. */
.boton-ajustes {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  width: 45px;
  min-width: 45px;
  height: 45px;
  min-height: 45px;
  margin-left: 15px;
  padding: 0;
  border: none;
  border-radius: 50%;
  overflow: hidden;
  /* Transparente a propósito (decisión del usuario): deja ver el degradado del fondo */
  background-color: transparent;
  color: var(--dg-texto-oscuro);
  box-shadow: var(--dg-sombra-tarjeta);
  transition:
    width 0.3s var(--dg-curva-salida),
    border-radius 0.3s var(--dg-curva-salida),
    background-color 0.2s var(--dg-curva-salida),
    transform 0.15s var(--dg-curva-salida);
}

.boton-ajustes :deep(.q-btn__content) {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  height: 100%;
  flex-wrap: nowrap;
}

.boton-ajustes__icono {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  flex-shrink: 0;
  transition:
    width 0.3s var(--dg-curva-salida),
    padding-left 0.3s var(--dg-curva-salida);
}

.boton-ajustes__texto {
  position: absolute;
  right: 0;
  width: 0;
  opacity: 0;
  white-space: nowrap;
  font-size: 0.92rem;
  font-weight: 600;
  color: var(--dg-texto-oscuro);
  transition:
    opacity 0.3s var(--dg-curva-salida),
    width 0.3s var(--dg-curva-salida),
    padding-right 0.3s var(--dg-curva-salida);
}

.boton-ajustes:hover,
.boton-ajustes:focus-visible {
  width: 168px;
  border-radius: 40px;
}

.boton-ajustes:hover .boton-ajustes__icono,
.boton-ajustes:focus-visible .boton-ajustes__icono {
  width: 30%;
  padding-left: 14px;
}

.boton-ajustes:hover .boton-ajustes__texto,
.boton-ajustes:focus-visible .boton-ajustes__texto {
  opacity: 1;
  width: 70%;
  padding-right: 14px;
}

/* El q-btn trae un contorno interior con !important (app.scss): aquí se pide el anillo exterior. */
.boton-ajustes:focus-visible {
  outline: 3px solid var(--dg-foco) !important;
  outline-offset: 2px;
}

.boton-ajustes:active {
  transform: translate(2px, 2px);
}

/*
 * Celular: los dos botones suben a las esquinas, a la altura del logo, y quedan como círculos
 * solo con icono (el nombre va en el aria-label). No se expanden: tocarían el logo.
 */
@media (max-width: 599px) {
  .modulos-page__acciones {
    position: absolute;
    top: 6px;
    left: 0;
    right: 0;
    z-index: 2;
    flex-direction: row;
    justify-content: space-between;
    pointer-events: none;
  }

  .boton-ajustes,
  .boton-cerrar-sesion {
    pointer-events: auto;
  }

  /* Sin «Ajustes», «Cerrar sesión» sigue en la esquina derecha. */
  .boton-cerrar-sesion {
    margin-left: auto;
  }

  .boton-ajustes {
    margin-left: 0;
  }

  .boton-ajustes,
  .boton-ajustes:hover,
  .boton-ajustes:focus-visible,
  .boton-cerrar-sesion,
  .boton-cerrar-sesion:hover,
  .boton-cerrar-sesion:focus-visible {
    width: 45px;
    border-radius: 50%;
  }

  .boton-ajustes__icono,
  .boton-ajustes:hover .boton-ajustes__icono,
  .boton-ajustes:focus-visible .boton-ajustes__icono,
  .boton-cerrar-sesion__icono,
  .boton-cerrar-sesion:hover .boton-cerrar-sesion__icono,
  .boton-cerrar-sesion:focus-visible .boton-cerrar-sesion__icono {
    width: 100%;
    padding-left: 0;
  }

  .boton-ajustes__texto,
  .boton-ajustes:hover .boton-ajustes__texto,
  .boton-ajustes:focus-visible .boton-ajustes__texto,
  .boton-cerrar-sesion__texto,
  .boton-cerrar-sesion:hover .boton-cerrar-sesion__texto,
  .boton-cerrar-sesion:focus-visible .boton-cerrar-sesion__texto {
    width: 0;
    padding-right: 0;
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .modulo-tarjeta,
  .modulo-tarjeta__imagen,
  .modulo-tarjeta__flecha,
  .boton-ajustes__icono,
  .boton-ajustes__texto,
  .boton-cerrar-sesion,
  .boton-cerrar-sesion__icono,
  .boton-cerrar-sesion__texto,
  .boton-ajustes,
  .tarjeta-perfil {
    transition: none;
  }

  .tarjeta-perfil__avatar {
    transition: none;
  }

  .modulo-tarjeta:hover,
  .modulo-tarjeta:hover .modulo-tarjeta__imagen,
  .modulo-tarjeta:hover .modulo-tarjeta__flecha,
  .boton-cerrar-sesion:active,
  .boton-ajustes:active,
  .tarjeta-perfil:hover,
  .tarjeta-perfil:hover .tarjeta-perfil__avatar {
    transform: none;
  }
}
</style>
