// Mini calendario de «Mi resumen» (rebanada 181): qué se marca cada día y qué dice su lista.
// Sin Vue y sin Quasar. Reutiliza las reglas y los textos de «Mi Calendario».

import { marcasPorDia } from './calendarioAdministrador.js'
import {
  horaEnElDia,
  juntasDelDia,
  marcasDeDiasConJuntas,
  marcasDeJunta,
  moverPeriodo,
  rangoVisible,
} from './juntas.js'
import {
  iconoDeVencimiento,
  marcasDeVencimiento,
  textoDeVencimiento,
  vencimientosDelDia,
} from './vencimientosEnCalendario.js'

// Orden de la lista del día.
const ORDEN_DE_TIPOS = ['junta', 'caso', 'auditoria', 'cumplimiento']

/**
 * Días que se piden: el mes en semanas completas y una semana más por lado, porque en celular la tira enseña
 * también la semana anterior y la siguiente al día elegido.
 * @param {string} iso - día elegido AAAA-MM-DD.
 * @returns {{ desde: string, hasta: string }}
 */
export const rangoParaPedir = (iso) => {
  const { desde, hasta } = rangoVisible('mes', iso)
  return { desde: moverPeriodo('semana', desde, -1), hasta: moverPeriodo('semana', hasta, 1) }
}

/** El mismo día en otro mes o, si ese mes es más corto, su último día. */
export const fechaEnMes = (iso, anio, mes) => {
  const [anioActual, mesActual] = iso.split('-').map(Number)
  return moverPeriodo('mes', iso, (anio - anioActual) * 12 + mes - mesActual)
}

// Días que toca una junta, de su inicio a su fin.
const diasDeJunta = ({ inicio, fin }) => {
  const dias = [inicio.slice(0, 10)]
  while (dias.at(-1) < fin.slice(0, 10)) dias.push(moverPeriodo('dia', dias.at(-1), 1))
  return dias
}

/**
 * Marca de cada día: lo más urgente que vence (la regla del dashboard del administrador) o, si solo hay juntas, «junta».
 * @param {Array<Object>} juntas - de `GET /juntas`.
 * @param {Array<Object>} vencimientos - de `vencimientosEnCalendario.js`.
 * @param {string} hoy - AAAA-MM-DD.
 * @returns {Object<string, 'vencido'|'pronto'|'a-tiempo'|'junta'>}
 */
export const marcasDelCalendario = (juntas, vencimientos, hoy) => ({
  ...marcasDeDiasConJuntas(juntas, juntas.flatMap(diasDeJunta)),
  ...marcasPorDia(vencimientos, hoy),
})

/**
 * Lista del día: las juntas por hora y después los vencimientos por tipo.
 * @param {number|string} usuarioId - cuenta de la sesión, para saber si le falta responder una junta.
 * @returns {Array<{ clave: string, tipo: string, icono: string, texto: string, detalle: string }>}
 */
export const elementosDelDia = (juntas, vencimientos, iso, usuarioId) => {
  return [
    ...juntasDelDia(juntas, iso).map((junta) => ({
      clave: `junta-${junta.id}`,
      tipo: 'junta',
      icono: 'groups',
      texto: junta.titulo,
      detalle: [horaEnElDia(junta, iso), ...marcasDeJunta(junta, usuarioId)].join(' · '),
    })),
    ...vencimientosDelDia(vencimientos, iso)
      .sort((a, b) => ORDEN_DE_TIPOS.indexOf(a.tipo) - ORDEN_DE_TIPOS.indexOf(b.tipo))
      .map((vencimiento) => ({
        clave: vencimiento.clave,
        tipo: vencimiento.tipo,
        icono: iconoDeVencimiento(vencimiento),
        texto: textoDeVencimiento(vencimiento),
        detalle: marcasDeVencimiento(vencimiento).join(' · '),
      })),
  ]
}
