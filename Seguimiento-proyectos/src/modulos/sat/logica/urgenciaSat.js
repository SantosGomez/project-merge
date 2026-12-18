// Urgencia de cada cliente del Monitoreo SAT (sin Vue ni red): qué opinión se muestra, qué cuenta
// como alerta y en qué orden aparecen los clientes al abrir la tabla.

export const DIAS_AVISO_EFIRMA = 30

/** La opinión de hoy si ya llegó; si no, el último resultado conocido (un negativo de ayer sigue siendo alerta). */
export const opinionMostrada = (fila) =>
  fila.opinion !== 'pendiente' ? fila.opinion : (fila.opinionResultado ?? 'pendiente')

export const efirmaEnRiesgo = (dias) =>
  dias !== null && dias !== undefined && dias <= DIAS_AVISO_EFIRMA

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

const PESO_OPINION = { negativo: 0, pendiente: 1, positivo: 2 }

/** Comparador de la columna «Opinión 32-D»: negativo, pendiente y positivo. */
export const ordenarOpinion = (a, b) =>
  (PESO_OPINION[opinionMostrada(a)] ?? 1) - (PESO_OPINION[opinionMostrada(b)] ?? 1)
