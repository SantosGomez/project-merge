// Reglas de los datos del cliente que comparten el formulario, Cumplimientos y el expediente: física o moral
// (rebanada 170), entrega anual (171) y contactos adicionales (172). Funciones puras. `tipoDeRfc` y
// `normalizarWhatsapp` son copias de `Backend/src/utils/datosCliente.js`; una prueba compara las dos.

import { NOMBRES_DE_MESES } from './honorarios.js'

export const MAX_CONTACTOS_POR_TIPO = 5
export const ETIQUETA_TIPO_PERSONA = Object.freeze({
  fisica: 'Persona física',
  moral: 'Persona moral',
})

const FORMA_CORREO = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/
const DIAS_DEL_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/**
 * Tipo de persona que dice un RFC completo; los genéricos (público en general y extranjeros) no dicen nada.
 * @param {string|null} rfc
 * @returns {'fisica'|'moral'|null}
 */
export const tipoDeRfc = (rfc) => {
  if (!rfc || /^X[AE]XX010101000$/i.test(rfc)) return null
  if (/^[A-ZÑ&]{3}\d{6}[A-Z0-9]{3}$/i.test(rfc)) return 'moral'
  if (/^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/i.test(rfc)) return 'fisica'
  return null
}

/** Número de WhatsApp como «+52…»: diez dígitos se toman como México. @returns {string|null} null si no es válido. */
export const normalizarWhatsapp = (valor) => {
  if (!/^\+?[\d\s().-]+$/.test(valor)) return null
  const digitos = valor.replace(/\D/g, '')
  if (digitos.length === 10 && !valor.startsWith('+')) return `+52${digitos}`
  return digitos.length >= 11 && digitos.length <= 15 ? `+${digitos}` : null
}

/** Fecha que se propone al encender «Cliente anual»: la declaración anual de cada tipo de persona. */
export const entregaAnualPropuesta = (tipoPersona) => (tipoPersona === 'fisica' ? '04-30' : '03-31')

/** @param {string} entrega - «MM-DD». @returns {{ mes: number, dia: number }} */
export const partesDeEntrega = (entrega) => {
  const [mes, dia] = entrega.split('-').map(Number)
  return { mes, dia }
}

/** Arma «MM-DD»; si el mes no llega a ese día, usa el último (31 de marzo → 30 de abril). */
export const armarEntrega = (mes, dia) =>
  [mes, Math.min(dia, DIAS_DEL_MES[mes - 1])].map((n) => String(n).padStart(2, '0')).join('-')

export const OPCIONES_DE_MES = NOMBRES_DE_MESES.map((label, i) => ({ value: i + 1, label }))
/** Días que existen en un mes, del 1 al 28, 29, 30 o 31. */
export const diasDelMes = (mes) => Array.from({ length: DIAS_DEL_MES[mes - 1] }, (_, i) => i + 1)

/** «31 de marzo» a partir de «03-31». */
export const textoDeEntrega = (entrega) => {
  const { mes, dia } = partesDeEntrega(entrega)
  return `${dia} de ${NOMBRES_DE_MESES[mes - 1].toLowerCase()}`
}

/**
 * Lo que se lee en Cumplimientos cuando un cliente no tiene obligaciones en el mes. En su propio mes de entrega (el
 * siguiente al periodo) un cliente anual sin obligaciones es que nadie se las ha asignado.
 * @param {{ entrega_anual?: string|null }} cliente
 * @param {string} periodo - AAAA-MM.
 */
export const textoSinObligaciones = (cliente, periodo) =>
  cliente.entrega_anual &&
  partesDeEntrega(cliente.entrega_anual).mes !== (Number(periodo.slice(5)) % 12) + 1
    ? `Anual · entrega el ${textoDeEntrega(cliente.entrega_anual)}`
    : 'Sin obligaciones asignadas'

const llaveDe = ({ tipo, valor }) => {
  const texto = String(valor ?? '').trim()
  return tipo === 'correo' ? texto.toLowerCase() : (normalizarWhatsapp(texto) ?? '')
}

/** Contactos listos para enviar, con el número como lo guarda el servidor. */
export const limpiarContactos = (contactos) =>
  contactos.map((contacto) => ({
    tipo: contacto.tipo,
    valor: contacto.tipo === 'correo' ? contacto.valor.trim() : llaveDe(contacto),
    nombre: contacto.nombre?.trim() || null,
    recibe_avisos: contacto.recibe_avisos,
  }))

/**
 * Valida los contactos adicionales.
 * @param {Array<{ tipo: string, valor: string }>} contactos
 * @param {string} [correoPrincipal] - Un adicional no puede repetirlo.
 * @returns {Object<number, string>} El error de cada renglón, por posición; vacío si todos están bien.
 */
export const erroresDeContactos = (contactos, correoPrincipal = '') => {
  const errores = {}
  const principal = String(correoPrincipal ?? '')
    .trim()
    .toLowerCase()
  contactos.forEach((contacto, i) => {
    const esCorreo = contacto.tipo === 'correo'
    const llave = llaveDe(contacto)
    if (esCorreo ? !FORMA_CORREO.test(llave) : llave === '') {
      errores[i] = esCorreo
        ? 'Escribe un correo como contacto@empresa.com o quita este contacto.'
        : 'Escribe 10 dígitos, o el número con la lada del país, o quita este contacto.'
    } else if (esCorreo && llave === principal) {
      errores[i] = 'Es el mismo correo principal. Escribe otro o quita este contacto.'
    } else if (
      contactos.slice(0, i).some((c) => c.tipo === contacto.tipo && llaveDe(c) === llave)
    ) {
      errores[i] = 'Este contacto ya está en la lista. Escribe otro o quítalo.'
    }
  })
  return errores
}

/** Enlace que abre WhatsApp con el mensaje ya escrito; quien lo abre decide si lo envía. */
export const enlaceDeWhatsapp = (numero, texto) =>
  `https://wa.me/${numero.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`

/** Texto del aviso para WhatsApp: el mensaje del correo y, si lleva, su lista de obligaciones. */
export const textoParaWhatsapp = ({ cliente, mensaje, detalles = [] }) =>
  [
    `Hola, ${cliente}:`,
    mensaje.trim(),
    detalles.map(({ etiqueta, valor }) => `• ${etiqueta}: ${valor}`).join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n')
