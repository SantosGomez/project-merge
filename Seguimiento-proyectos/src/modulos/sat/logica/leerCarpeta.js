// Lectura de la carpeta de resultados del programa de descarga del SAT, hecha en el navegador (sin Vue ni red).
// La persona elige la carpeta; aquí se interpreta su `_Resumen/historial.csv` y se ubican los PDFs por nombre.

export const DIAS_POR_OMISION = 7
export const MAX_PDF = 10 * 1024 * 1024
const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/

/** Divide un CSV (comillas dobles, CRLF/LF, BOM) en filas de textos. */
export const parsearCsv = (texto) => {
  const filas = []
  let fila = []
  let campo = ''
  let entreComillas = false
  const contenido = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto
  for (let i = 0; i < contenido.length; i += 1) {
    const c = contenido[i]
    if (entreComillas) {
      if (c === '"' && contenido[i + 1] === '"') {
        campo += '"'
        i += 1
      } else if (c === '"') entreComillas = false
      else campo += c
    } else if (c === '"') entreComillas = true
    else if (c === ',') {
      fila.push(campo)
      campo = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && contenido[i + 1] === '\n') i += 1
      fila.push(campo)
      campo = ''
      if (fila.some((x) => x !== '')) filas.push(fila)
      fila = []
    } else campo += c
  }
  fila.push(campo)
  if (fila.some((x) => x !== '')) filas.push(fila)
  return filas
}

const dos = (n) => String(n).padStart(2, '0')
const lista = (texto, separador) =>
  String(texto || '')
    .split(separador)
    .map((x) => x.trim())
    .filter(Boolean)

/** `dd/mm/AAAA HH:mm` → `{ momento: Date, texto: 'AAAA-MM-DD HH:mm:ss' }` o null. */
export const leerFecha = (valor) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/.exec(String(valor || '').trim())
  if (!m) return null
  const [d, mes, a, h, mi] = m.slice(1).map(Number)
  const momento = new Date(a, mes - 1, d, h, mi)
  if (momento.getMonth() !== mes - 1 || momento.getDate() !== d) return null
  return { momento, texto: `${a}-${dos(mes)}-${dos(d)} ${dos(h)}:${dos(mi)}:00` }
}

/**
 * Revisiones del historial de los últimos `dias` días (incluido hoy); la última gana por RFC y fecha.
 * @param {string} texto - Contenido de historial.csv.
 * @param {number} [dias]
 * @param {Date} [ahora]
 * @returns {Array<{ revision: Object, momento: Date }>}
 */
export const revisionesDelHistorial = (texto, dias = DIAS_POR_OMISION, ahora = new Date()) => {
  const filas = parsearCsv(texto)
  if (filas.length < 2) return []
  const encabezado = filas[0].map((x) => x.trim())
  const corte = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - (dias - 1))
  const porClave = new Map()
  for (const valores of filas.slice(1)) {
    const f = Object.fromEntries(encabezado.map((nombre, i) => [nombre, valores[i] ?? '']))
    const fecha = leerFecha(f.fecha)
    const rfc = String(f.rfc || '')
      .trim()
      .toUpperCase()
    if (!fecha || fecha.momento < corte || !RFC.test(rfc)) continue
    const opinion = String(f.opinion || '')
      .trim()
      .toLowerCase()
    porClave.set(`${rfc}|${fecha.texto}`, {
      momento: fecha.momento,
      revision: {
        rfc,
        nombre: String(f.nombre || '').trim(),
        fecha_revision: fecha.texto,
        metodo: 'efirma',
        csf_ok: String(f.csf_ok).trim() === 'Sí',
        opinion_ok: String(f.opinion_ok).trim() === 'Sí',
        opinion: opinion === 'positivo' || opinion === 'negativo' ? opinion : '',
        folio_32d: String(f.folio_32d || '').trim(),
        estatus: String(f.estatus || '').trim(),
        regimenes: lista(f.regimenes, ';'),
        codigo_postal: String(f.codigo_postal || '').trim() || null,
        alertas: lista(f.alertas, '|'),
        errores: [],
      },
    })
  }
  return [...porClave.values()]
}

/**
 * Ubica en los archivos elegidos el historial y los PDFs del programa.
 * Sirve si se eligió la carpeta de salida o una que la contenga.
 * @param {Array<{ webkitRelativePath: string, name: string, size: number }>} archivos
 * @returns {{ historial: Object|null, pdfs: Map<string, Object> }} `pdfs` por `RFC|CSF|AAAAMMDD`.
 */
export const ubicarArchivos = (archivos) => {
  let historial = null
  let raiz = ''
  for (const a of archivos) {
    const ruta = a.webkitRelativePath || a.name
    if (/(^|\/)_Resumen\/historial\.csv$/.test(ruta)) {
      historial = a
      raiz = ruta.slice(0, ruta.length - '_Resumen/historial.csv'.length)
      break
    }
  }
  const pdfs = new Map()
  if (!historial) return { historial, pdfs }
  for (const a of archivos) {
    const ruta = a.webkitRelativePath || a.name
    if (!ruta.startsWith(raiz) || a.size > MAX_PDF) continue
    const m = /^([^/]+)\/(\d{4})\/(\d{2})\/([A-Z0-9&Ñ]+)_(CSF|32D)_(\d{8})\.pdf$/.exec(
      ruta.slice(raiz.length),
    )
    if (m && (m[1] === m[4] || m[1].startsWith(`${m[4]} - `)))
      pdfs.set(`${m[4]}|${m[5]}|${m[6]}`, a)
  }
  return { historial, pdfs }
}

/** PDF de una corrida entre los ubicados, o undefined. */
export const buscarPdf = (pdfs, rfc, marca, momento) =>
  pdfs.get(
    `${rfc}|${marca}|${momento.getFullYear()}${dos(momento.getMonth() + 1)}${dos(momento.getDate())}`,
  )
