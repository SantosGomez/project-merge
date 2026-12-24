// Abre el archivo del kardex en el navegador (rebanada 167): el archivo no se manda al servidor. Solo se carga con la
// ventana «Importar kardex», porque los lectores pesan.

import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/legacy/build/pdf.min.mjs'
// Con `?worker` Vite lo empaqueta como .js propio: nginx no sirve bien «.mjs» y la política de seguridad solo admite procesos propios.
import ProcesoPdf from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'
import leerExcel from 'read-excel-file/universal-single-thread'

import { leerKardex, renglonesDeCeldas, renglonesDeTextos } from './kardexContpaqi.js'

const TAMANO_MAXIMO = 10 * 1024 * 1024
const PAGINAS_MAXIMAS = 300

/** Error con un texto para la persona. */
const aviso = (mensaje) => Object.assign(new Error(mensaje), { mensaje })

/** El proceso que lee los PDF. Si no carga (p. ej. tras publicar una versión), pdf.js esperaría para siempre. */
let falloDelProceso
const prepararProceso = () => {
  if (GlobalWorkerOptions.workerPort) return
  const proceso = new ProcesoPdf()
  falloDelProceso = new Promise((_, rechazar) => {
    proceso.addEventListener('error', () => {
      GlobalWorkerOptions.workerPort = null
      rechazar(aviso('No se pudo abrir el lector de PDF. Recarga la página e intenta de nuevo.'))
    })
  })
  falloDelProceso.catch(() => {})
  GlobalWorkerOptions.workerPort = proceso
}

const renglonesDePdf = async (archivo) => {
  prepararProceso()
  const tarea = getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), verbosity: 0 })
  try {
    const pdf = await Promise.race([tarea.promise, falloDelProceso])
    if (pdf.numPages > PAGINAS_MAXIMAS)
      throw aviso(`El PDF tiene más de ${PAGINAS_MAXIMAS} hojas. Divídelo en varios.`)
    const renglones = []
    for (let n = 1; n <= pdf.numPages; n += 1) {
      const pagina = await pdf.getPage(n)
      renglones.push(...renglonesDeTextos((await pagina.getTextContent()).items))
    }
    if (renglones.length === 0)
      throw aviso('El PDF no tiene texto: parece escaneado. Genéralo otra vez desde CONTPAQi.')
    return renglones
  } finally {
    // Sin esperar: si el proceso no cargó, tampoco respondería al cierre.
    tarea.destroy().catch(() => {})
  }
}

const renglonesDeExcel = async (archivo) =>
  (await leerExcel(archivo)).flatMap((hoja) => renglonesDeCeldas(hoja.data))

/**
 * @param {File} archivo - PDF o Excel (.xlsx) generado por CONTPAQi.
 * @returns {Promise<Array<Object>>} Los kardex que trae (ver `leerKardex`).
 * @throws {{ mensaje: string }} Si no se puede leer o no es un kardex.
 */
export const leerArchivoDeKardex = async (archivo) => {
  const nombre = archivo.name.toLowerCase()
  if (archivo.size > TAMANO_MAXIMO) throw aviso('El archivo pesa más de 10 MB.')
  if (nombre.endsWith('.xls'))
    throw aviso('Es un Excel antiguo (.xls). Ábrelo y guárdalo como «Libro de Excel (.xlsx)».')
  if (!nombre.endsWith('.pdf') && !nombre.endsWith('.xlsx'))
    throw aviso('No es un PDF ni un Excel (.xlsx).')
  let renglones
  try {
    renglones = nombre.endsWith('.pdf')
      ? await renglonesDePdf(archivo)
      : await renglonesDeExcel(archivo)
  } catch (error) {
    if (error?.mensaje) throw error
    throw aviso('No se pudo abrir: puede estar dañado o tener contraseña.')
  }
  const kardex = leerKardex(renglones)
  if (kardex.length === 0)
    throw aviso('No parece un «Kárdex de vacaciones del empleado» de CONTPAQi.')
  return kardex
}
