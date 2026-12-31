// Urgencia de cada cliente del Monitoreo SAT (sin Vue ni red): qué opinión se muestra, qué cuenta
// como alerta y en qué orden aparecen los clientes al abrir la tabla.

export const DIAS_AVISO_EFIRMA = 30

/** La opinión de hoy si ya llegó; si no, el último resultado conocido (un negativo de ayer sigue siendo alerta). */
export const opinionMostrada = (fila) =>
  fila.opinion !== 'pendiente' ? fila.opinion : (fila.opinionResultado ?? 'pendiente')

const ETIQUETAS_OPINION = {
  positivo: 'Positivo',
  negativo: 'Negativo',
  sin_obligaciones: 'Sin obligaciones',
  no_inscrito: 'No inscrito',
  pendiente: 'Pendiente',
  // Opinión del IMSS (rebanada 204b)
  positiva: 'Positiva',
  negativa: 'Negativa',
  sin_opinion: 'Sin opinión',
}
const CLASES_OPINION = {
  positivo: 'bg-dg-exito-fondo text-dg-exito',
  negativo: 'bg-dg-error-fondo text-dg-error',
  sin_obligaciones: 'bg-dg-info-fondo text-dg-info-texto',
  no_inscrito: 'bg-dg-info-fondo text-dg-info-texto',
  pendiente: 'bg-dg-aviso-fondo text-dg-aviso-texto',
  positiva: 'bg-dg-exito-fondo text-dg-exito',
  negativa: 'bg-dg-error-fondo text-dg-error',
  sin_opinion: 'bg-dg-info-fondo text-dg-info-texto',
}
export const etiquetaOpinion = (valor) => ETIQUETAS_OPINION[valor] ?? valor
export const claseOpinion = (valor) => CLASES_OPINION[valor]

export const efirmaEnRiesgo = (dias) =>
  dias !== null && dias !== undefined && dias <= DIAS_AVISO_EFIRMA

export const textoEfirma = (dias) => {
  if (dias === null || dias === undefined) return 'Sin dato'
  if (dias < 0) return `Venció hace ${-dias} días`
  return dias === 1 ? 'En 1 día' : `En ${dias} días`
}

/** Colores del semáforo de renovación, compartidos por la e.firma y el REPSE (rebanada 197). */
export const CLASES_SEMAFORO = Object.freeze({
  verde: 'bg-dg-exito-fondo text-dg-exito',
  amarillo: 'bg-dg-vence-pronto-fondo text-dg-aviso-texto',
  rojo: 'bg-dg-error-fondo text-dg-error',
})

/** Verde de 90 a 61 días, amarillo de 60 a 31 y rojo desde 30 (lo mismo que cuenta como alerta). */
export const claseEfirma = (dias) => {
  if (dias === null || dias === undefined) return 'text-dg-texto-secundario'
  if (efirmaEnRiesgo(dias)) return CLASES_SEMAFORO.rojo
  if (dias <= 60) return CLASES_SEMAFORO.amarillo
  return dias <= 90 ? CLASES_SEMAFORO.verde : ''
}

export const tieneAlerta = (fila) =>
  opinionMostrada(fila) === 'negativo' || efirmaEnRiesgo(fila.efirmaDias)

/**
 * Grupo de urgencia (menor = más urgente): 0 e.firma vencida, 1 opinión negativa, 2 e.firma por vencer,
 * 3 algo pendiente de hoy (constancia u opinión), 4 al día.
 */
export function grupoUrgencia(fila) {
  const dias = fila.efirmaDias
  if (dias !== null && dias !== undefined && dias < 0) return 0
  if (opinionMostrada(fila) === 'negativo') return 1
  if (efirmaEnRiesgo(dias)) return 2
  if (fila.constancia !== 'hoy' || fila.opinion === 'pendiente') return 3
  return 4
}

const compararNombre = (a, b) =>
  String(a.nombre ?? '').localeCompare(String(b.nombre ?? ''), 'es', { sensitivity: 'base' }) ||
  String(a.rfc ?? '').localeCompare(String(b.rfc ?? ''))

/** Copia de las filas, de la más urgente a la menos; dentro de cada grupo, por nombre. */
export const ordenarPorUrgencia = (filas) =>
  [...filas].sort((a, b) => grupoUrgencia(a) - grupoUrgencia(b) || compararNombre(a, b))

const PESO_OPINION = { negativo: 0, pendiente: 1, no_inscrito: 2, sin_obligaciones: 3, positivo: 4 }

/** Comparador de la columna «Opinión 32-D»: negativo, pendiente, no inscrito, sin obligaciones y positivo. */
export const ordenarOpinion = (a, b) =>
  (PESO_OPINION[opinionMostrada(a)] ?? 1) - (PESO_OPINION[opinionMostrada(b)] ?? 1)

/** Días hábiles (lunes a viernes) sin revisión a partir de los cuales un cliente sale como «Sin revisión reciente». */
export const DIAS_HABILES_SIN_REVISION = 3

/**
 * Días hábiles (lunes a viernes) transcurridos desde el día de la revisión, sin contarlo, hasta hoy inclusive.
 * No considera días festivos. Devuelve null si la fecha no es válida.
 * La fecha llega como ISO en UTC o como `AAAA-MM-DD HH:mm:ss` local: se lee completa para no cambiar de día.
 */
export function diasHabilesSinRevision(fechaRevision, hoy = new Date()) {
  const revision = new Date(String(fechaRevision ?? '').replace(' ', 'T'))
  if (!fechaRevision || Number.isNaN(revision.getTime())) return null
  const cursor = new Date(revision.getFullYear(), revision.getMonth(), revision.getDate())
  const fin = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  let dias = 0
  for (cursor.setDate(cursor.getDate() + 1); cursor <= fin; cursor.setDate(cursor.getDate() + 1)) {
    const diaSemana = cursor.getDay()
    if (diaSemana !== 0 && diaSemana !== 6) dias += 1
  }
  return dias
}

/** El cliente lleva más de 3 días hábiles sin una revisión del programa (desactivado, borrado o con fallas). */
export const sinRevisionReciente = (fila, hoy = new Date()) => {
  const dias = diasHabilesSinRevision(fila?.fechaRevision, hoy)
  return dias !== null && dias > DIAS_HABILES_SIN_REVISION
}
