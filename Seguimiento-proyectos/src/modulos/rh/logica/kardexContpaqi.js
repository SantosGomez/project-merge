// Lector del «Kárdex de vacaciones del empleado» de CONTPAQi Nóminas (rebanada 167). Funciones puras: reciben los
// renglones del archivo (PDF o Excel) como listas de textos de izquierda a derecha, sin importar en qué columna caen.

const FECHA = /\b(\d{2})\/(\d{2})\/(\d{4})\b/g
const NUMERO = /-?\d+(?:\.\d+)?/g
const PERSONA = /^(\d{1,6})\s*\.\s*(\D+)$/

/** Sin acentos, en minúsculas y con un solo espacio. */
const normalizar = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** Fechas DD/MM/AAAA de un renglón como AAAA-MM-DD. */
const fechasDe = (texto) => [...texto.matchAll(FECHA)].map(([, d, m, a]) => `${a}-${m}-${d}`)

/** Números de un renglón sin contar los de sus fechas. */
const numerosDe = (texto) => (texto.replace(FECHA, ' ').match(NUMERO) ?? []).map(Number)

const contar = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
const enDias = (n) => contar(n, 'día', 'días')

/**
 * Junta los textos sueltos de una página de PDF en renglones, de arriba abajo y de izquierda a derecha.
 * @param {Array<{ str: string, transform: number[] }>} textos - `items` de `getTextContent()` de pdf.js.
 * @returns {string[][]}
 */
export const renglonesDeTextos = (textos) => {
  const visibles = textos
    .filter((t) => t.str?.trim())
    .map((t) => ({ x: t.transform[4], y: t.transform[5], texto: t.str.trim() }))
    .sort((a, b) => b.y - a.y || a.x - b.x)
  const renglones = []
  for (const t of visibles) {
    const ultimo = renglones.at(-1)
    if (ultimo && Math.abs(ultimo.y - t.y) <= 3) ultimo.textos.push(t)
    else renglones.push({ y: t.y, textos: [t] })
  }
  return renglones.map((r) => r.textos.sort((a, b) => a.x - b.x).map((t) => t.texto))
}

/**
 * Convierte las celdas de una hoja de Excel en renglones de texto. Una fecha de Excel llega como Date en UTC.
 * @param {Array<Array<*>>} filas
 * @returns {string[][]}
 */
export const renglonesDeCeldas = (filas) => {
  const dos = (n) => String(n).padStart(2, '0')
  const comoTexto = (celda) =>
    celda instanceof Date
      ? `${dos(celda.getUTCDate())}/${dos(celda.getUTCMonth() + 1)}/${celda.getUTCFullYear()}`
      : String(celda).trim()
  return filas
    .map((fila) => fila.filter((c) => c !== null && c !== undefined).map(comoTexto))
    .map((fila) => fila.filter(Boolean))
    .filter((fila) => fila.length > 0)
}

/** Revisa que un kardex se haya leído completo: su propio total debe coincidir con lo que se encontró. */
const problemaDe = (k) => {
  if (k.mezclado)
    return 'Trae datos de más de una persona y no se distinguen: genera un archivo por persona.'
  if (!k.nombre) return 'No se encontró el nombre de la persona en el kardex.'
  if (!k.fecha_ingreso) return 'No se encontró la fecha de inicio de la relación laboral.'
  if (k.ilegibles > 0)
    return `No se ${k.ilegibles === 1 ? 'entendió' : 'entendieron'} ${contar(k.ilegibles, 'renglón', 'renglones')} de vacaciones tomadas.`
  if (k.tomadas === null) return 'No se encontró el total del kardex: puede faltar una hoja.'
  const suma = k.registros.reduce((total, r) => total + r.dias, 0)
  if (Math.abs(suma - k.tomadas) > 0.001)
    return `No se leyó completo: las vacaciones encontradas suman ${enDias(suma)} y el kardex dice ${k.tomadas}.`
  return ''
}

/**
 * Lee uno o varios kardex de los renglones de un archivo (CONTPAQi puede imprimir a varias personas seguidas).
 * @param {string[][]} renglones
 * @returns {Array<{ clave: string, nombre: string, al: string|null, fecha_ingreso: string|null, tomadas: number|null,
 *   saldo: number|null, registros: Array<{ fecha_inicio: string, fecha_fin: string, dias: number }>, problema: string }>}
 *   Vacío si no es un kardex. `problema` dice por qué uno no se puede importar.
 */
export const leerKardex = (renglones) => {
  const encontrados = []
  let actual = null
  let al = null
  let esKardex = false
  for (const celdas of renglones) {
    const texto = celdas.join(' ').replace(/\s+/g, ' ').trim()
    const comparable = normalizar(texto)
    if (comparable.includes('kardex de vacaciones')) {
      esKardex = true
      al = fechasDe(texto)[0] ?? null
      continue
    }
    if (!esKardex) continue
    const persona = texto.match(PERSONA)
    if (persona) {
      // En la hoja siguiente de la misma persona se repite el encabezado: sigue siendo el mismo kardex.
      if (actual?.clave === persona[1] && actual.nombre === persona[2].trim()) continue
      actual = {
        clave: persona[1],
        nombre: persona[2].trim(),
        al,
        fecha_ingreso: null,
        tomadas: null,
        saldo: null,
        registros: [],
        ilegibles: 0,
        mezclado: false,
      }
      encontrados.push(actual)
      continue
    }
    if (!actual) continue
    if (comparable.startsWith('inicio relacion laboral')) {
      // Solo hay uno por persona: otro significa que no se reconoció el nombre de la siguiente.
      if (actual.fecha_ingreso) actual.mezclado = true
      actual.fecha_ingreso = fechasDe(texto)[0] ?? null
    } else if (comparable.startsWith('vacaciones tomadas')) {
      // Fecha de registro, inicial y final; el primer número son los días tomados y el segundo, el saldo.
      const fechas = fechasDe(texto)
      const [dias] = numerosDe(texto)
      if (fechas.length < 3 || dias === undefined) actual.ilegibles += 1
      else actual.registros.push({ fecha_inicio: fechas[1], fecha_fin: fechas[2], dias })
    } else if (comparable.startsWith('total de aniversarios')) {
      const [tomadas, , saldo] = numerosDe(texto)
      if (actual.tomadas !== null) actual.mezclado = true
      actual.tomadas = tomadas ?? null
      actual.saldo = saldo ?? null
    }
  }
  return encontrados.map(({ ilegibles, mezclado, ...k }) => ({
    ...k,
    problema: problemaDe({ ...k, ilegibles, mezclado }),
  }))
}

const palabrasDe = (nombre) =>
  normalizar(nombre)
    .split(/[^a-zñ]+/)
    .filter((p) => p.length > 2)

/**
 * Cuenta a la que parece pertenecer un kardex. CONTPAQi escribe primero los apellidos: se comparan las palabras sin
 * importar el orden, y solo se propone si hay una sola cuenta que coincida.
 * @param {string} nombre - Nombre en el kardex.
 * @param {Array<{ value: number, label: string }>} opciones - Personas que se pueden elegir.
 * @returns {number|null}
 */
export const proponerPersona = (nombre, opciones) => {
  const delKardex = new Set(palabrasDe(nombre))
  const coinciden = opciones.filter(({ label }) => {
    const deLaCuenta = palabrasDe(label)
    return deLaCuenta.length >= 2 && deLaCuenta.every((p) => delKardex.has(p))
  })
  return coinciden.length === 1 ? coinciden[0].value : null
}

/** ¿Guardar cambiaría algo? */
export const hayAlgoNuevo = (revision) =>
  revision.ingreso.anterior !== revision.ingreso.final ||
  revision.registros.some((r) => r.resultado === 'nuevo')

/** «16 vacaciones nuevas, 2 que ya estaban y 1 que no se puede registrar». */
export const textoDeRegistros = (registros) => {
  const cuantos = (que) => registros.filter((r) => r.resultado === que).length
  const partes = [contar(cuantos('nuevo'), 'vacación nueva', 'vacaciones nuevas')]
  if (cuantos('ya_estaba'))
    partes.push(contar(cuantos('ya_estaba'), 'que ya estaba', 'que ya estaban'))
  if (cuantos('rechazado'))
    partes.push(
      contar(cuantos('rechazado'), 'que no se puede registrar', 'que no se pueden registrar'),
    )
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : partes[0]
}

/**
 * Compara el saldo de CONTPAQi con el que daría el sistema.
 * @param {number|null} deContpaqi
 * @param {{ saldo: number, vencidos: number }} totales - Los que respondió el servidor.
 * @returns {{ explicada: boolean, texto: string }} `explicada` es falso si alguien debe revisar la diferencia.
 */
export const compararSaldos = (deContpaqi, totales) => {
  if (deContpaqi === null)
    return { explicada: false, texto: 'El kardex no trae su saldo: compáralo a mano.' }
  const diferencia = Math.round((deContpaqi - totales.saldo) * 100) / 100
  if (diferencia === 0) return { explicada: true, texto: 'Los dos saldos coinciden.' }
  if (diferencia === totales.vencidos)
    return {
      explicada: true,
      texto: `La diferencia de ${enDias(diferencia)} es por días vencidos, que CONTPAQi sigue sumando.`,
    }
  const vencidos = totales.vencidos > 0 ? ` (${enDias(totales.vencidos)} por vencidos)` : ''
  return {
    explicada: false,
    texto: `Hay una diferencia de ${enDias(Math.abs(diferencia))}${vencidos}. Revísala con su kardex.`,
  }
}
