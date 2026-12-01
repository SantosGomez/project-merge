// Niveles de acceso por sección (rebanada 65c). Funciones puras, sin Vue.
// El backend calcula el nivel de cada sección (excepción guardada o, si no hay, el que da el rol) y lo
// entrega en `permisos` al iniciar sesión y en /auth/perfil: { [modulo]: { [seccion]: nivel } }.
// Aquí solo se lee. El servidor vuelve a comprobarlo en cada petición.

const ORDEN_DE_NIVELES = { sin_acceso: 0, lectura: 1, edicion: 2 }

/**
 * @param {{ permisos?: Object }|null|undefined} sesion - store de sesión (o cualquier objeto con `permisos`).
 * @param {string} modulo - módulo ('documentos').
 * @param {string} seccion - sección del módulo ('recepcion'…).
 * @returns {'sin_acceso'|'lectura'|'edicion'} `sin_acceso` si falta el dato o el nivel no es válido.
 */
export const nivelEn = (sesion, modulo, seccion) => {
  const nivel = sesion?.permisos?.[modulo]?.[seccion]
  return Object.hasOwn(ORDEN_DE_NIVELES, nivel) ? nivel : 'sin_acceso'
}

/**
 * ¿La sesión tiene al menos este nivel en la sección?
 * @param {{ permisos?: Object }|null|undefined} sesion
 * @param {string} modulo
 * @param {string} seccion
 * @param {'lectura'|'edicion'} minimo
 * @returns {boolean}
 */
export const tieneNivel = (sesion, modulo, seccion, minimo) =>
  ORDEN_DE_NIVELES[nivelEn(sesion, modulo, seccion)] >= ORDEN_DE_NIVELES[minimo]
