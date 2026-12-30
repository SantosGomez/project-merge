// Lectura de la carpeta de resultados del programa de descarga del SAT, hecha en el navegador (sin Vue ni red).
// La persona elige la carpeta; aquí se interpreta su historial (motor v1.2 o v2.0+) y se ubican los PDFs por nombre.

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
        // Resultado tal como lo dice el SAT: el servidor reconoce los que no son positivo ni negativo.
        sentido_32d: String(f.opinion || '').trim(),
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

/** `dd/mm/AAAA` → `AAAA-MM-DD`, o null. */
const fechaISO = (valor) => leerFecha(`${valor ?? ''} 00:00`)?.texto.slice(0, 10) ?? null

/**
 * Agrega el vencimiento de la e.firma y los errores, que el historial no trae. El estado del motor solo describe la
 * última corrida de cada RFC, así que las anteriores quedan sin ellos. Un estado ausente o dañado no impide la carga.
 * @param {Array<{ revision: Object, momento: Date }>} filas - Las de `revisionesDelHistorial`.
 * @param {string} textoEstado - Contenido de ultimo_estado.json.
 */
export const completarConEstado = (filas, textoEstado) => {
  let estado = null
  try {
    estado = JSON.parse(textoEstado)
  } catch {
    // Sin estado legible: se carga lo que trae el historial.
  }
  return filas.map(({ revision, momento }) => {
    const ultimo = estado?.[revision.rfc]
    const corresponde = leerFecha(ultimo?.ultima_revision)?.texto === revision.fecha_revision
    return {
      momento,
      revision: {
        ...revision,
        efirma_vence: corresponde ? fechaISO(ultimo.efirma_vence) : null,
        errores: corresponde ? (ultimo.errores ?? []) : [],
      },
    }
  })
}

/**
 * Ubica en los archivos elegidos el historial y los PDFs del programa.
 * Sirve si se eligió la carpeta de salida o una que la contenga.
 * @param {Array<{ webkitRelativePath: string, name: string, size: number }>} archivos
 * @returns {{ historial: Object|null, estado: Object|null, pdfs: Map<string, Object> }} `pdfs` por `RFC|CSF|AAAAMMDD`.
 */
// Historial según la versión del motor: v1.2 «_Resumen/historial.csv», v2.0+ «Resúmenes/Historial de revisiones.csv».
const HISTORIALES = ['_Resumen/historial.csv', 'Resúmenes/Historial de revisiones.csv']
const ESTADO = '_Sistema/Estado/ultimo_estado.json'

// Windows o el navegador pueden entregar los acentos descompuestos (NFD): se comparan en NFC.
const rutaDe = (a) => String(a.webkitRelativePath || a.name).normalize('NFC')

const esCarpetaDelRfc = (carpeta, rfc) => carpeta === rfc || carpeta.startsWith(`${rfc} - `)

/** Clave `RFC|CSF|AAAAMMDD` (o `RFC|CSF|VIGENTE`) de un PDF, con la ruta relativa a la carpeta de salida. */
const claveDePdf = (relativa) => {
  // v1.2: «<RFC> - <Nombre>/AAAA/MM/<RFC>_CSF_AAAAMMDD.pdf»
  let m = /^([^/]+)\/\d{4}\/\d{2}\/([A-Z0-9&Ñ]+)_(CSF|32D)_(\d{8})\.pdf$/.exec(relativa)
  if (m) return esCarpetaDelRfc(m[1], m[2]) ? `${m[2]}|${m[3]}|${m[4]}` : null
  // v2.0+: «Clientes/<RFC> - <Nombre>/<documento>/AAAA/MM Mes/CSF <RFC> DD-MM-AAAA.pdf»
  m =
    /^Clientes\/([^/]+)\/(?:Constancia de Situación Fiscal|Opinión 32-D)\/\d{4}\/\d{2} [^/]+\/(CSF|32D) ([A-Z0-9&Ñ]+) (\d{2})-(\d{2})-(\d{4})\.pdf$/.exec(
      relativa,
    )
  if (m) return esCarpetaDelRfc(m[1], m[3]) ? `${m[3]}|${m[2]}|${m[6]}${m[5]}${m[4]}` : null
  // v2.0+: copia vigente «Clientes/<RFC> - <Nombre>/CSF VIGENTE - <RFC>.pdf»
  m = /^Clientes\/([^/]+)\/(CSF|32D) VIGENTE - ([A-Z0-9&Ñ]+)\.pdf$/.exec(relativa)
  if (m) return esCarpetaDelRfc(m[1], m[3]) ? `${m[3]}|${m[2]}|VIGENTE` : null
  return null
}

export const ubicarArchivos = (archivos) => {
  let historial = null
  let raiz = ''
  for (const a of archivos) {
    const ruta = rutaDe(a)
    const nombre = HISTORIALES.find((h) => ruta === h || ruta.endsWith(`/${h}`))
    if (nombre) {
      historial = a
      raiz = ruta.slice(0, ruta.length - nombre.length)
      break
    }
  }
  const pdfs = new Map()
  if (!historial) return { historial, estado: null, pdfs }
  const estado = archivos.find((a) => rutaDe(a) === raiz + ESTADO) ?? null
  for (const a of archivos) {
    const ruta = rutaDe(a)
    if (!ruta.startsWith(raiz) || a.size > MAX_PDF) continue
    const clave = claveDePdf(ruta.slice(raiz.length))
    if (clave) pdfs.set(clave, a)
  }
  return { historial, estado, pdfs }
}

/**
 * PDF de una corrida entre los ubicados, o undefined. Si no hay PDF fechado (el motor v2 no lo guarda
 * cuando el documento no cambió), la revisión más reciente del RFC usa la copia VIGENTE.
 */
export const buscarPdf = (pdfs, rfc, marca, momento, { esLaMasReciente = false } = {}) =>
  pdfs.get(
    `${rfc}|${marca}|${momento.getFullYear()}${dos(momento.getMonth() + 1)}${dos(momento.getDate())}`,
  ) ?? (esLaMasReciente ? pdfs.get(`${rfc}|${marca}|VIGENTE`) : undefined)
