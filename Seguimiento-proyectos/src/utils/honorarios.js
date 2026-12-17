// Honorarios por mes (rebanada 66c). Funciones puras, sin Vue.
// Los montos llegan de la API como texto con dos decimales y los totales los suma el backend: aquí solo se muestran.
// Desde la 109 las participaciones se capturan como porcentaje del «Honorario total + IVA» (`pct_*`); la API devuelve
// además los pesos ya calculados (`participacion_*`).

import { fechaADominioBackend, fechaParaFormulario } from './fechasCaso.js'
import { nivelEn } from './permisos.js'

/** Nombres de los meses, de enero a diciembre. */
export const NOMBRES_DE_MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

const SIN_DATO = '—'

const formatoPesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

/**
 * ¿La sesión puede ver «Honorarios»? Solo con nivel `edicion` (rebanada 107): administrador y administrativo por
 * su rol, y un contador por excepción. El backend lo vuelve a comprobar.
 * @param {{ permisos?: Object }|null|undefined} sesion - store de sesión.
 * @returns {boolean}
 */
export const puedeVerHonorarios = (sesion) =>
  nivelEn(sesion, 'seguimiento', 'honorarios') === 'edicion'

/**
 * Monto en pesos mexicanos a partir del texto de la API («80000.00» → «$80,000.00»).
 * @param {string|null|undefined} texto
 * @returns {string} el monto, o un guion si no hay un monto válido.
 */
export const formatearMonto = (texto) => {
  if (typeof texto !== 'string' || !/^\d+(\.\d+)?$/.test(texto.trim())) return SIN_DATO
  return formatoPesos.format(texto.trim())
}

/**
 * Tiempo de trabajo en horas y minutos (450 → «7 h 30 min»; 480 → «8 h»).
 * @param {number|null|undefined} minutos
 * @returns {string} el tiempo, o un guion si no hay dato.
 */
export const formatearTiempo = (minutos) => {
  if (!Number.isInteger(minutos) || minutos < 0) return SIN_DATO
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  if (horas === 0) return `${resto} min`
  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`
}

/**
 * Lo cobrado de una fila: la suma de sus cobros, en centavos enteros (nunca flotante).
 * @param {{ cobros?: Array<{ monto: string }> }} fila
 * @returns {number} centavos.
 */
export const cobradoDeFila = (fila) =>
  (fila?.cobros ?? []).reduce((suma, cobro) => suma + (montoACentavos(cobro.monto) || 0), 0)

/** @returns {number} centavos que faltan por cobrar de la fila (nunca negativo). */
export const saldoDeFila = (fila) =>
  Math.max(0, (montoACentavos(fila?.honorarios_total) || 0) - cobradoDeFila(fila))

/**
 * En cuántos cobros se divide el honorario (`cantidad_cobros`, de 1 a 12). Una fila sin ese dato toma la cantidad de
 * cobros que ya tiene, y al menos 1.
 * @param {{ cantidad_cobros?: number, cobros?: Array }} fila
 * @returns {number}
 */
export const cantidadDeCobros = (fila) =>
  Number.isInteger(fila?.cantidad_cobros) && fila.cantidad_cobros >= 1
    ? fila.cantidad_cobros
    : Math.max(1, fila?.cobros?.length ?? 0)

/**
 * Monto del siguiente cobro (rebanada 114): el saldo entre los cobros que faltan, truncado al centavo; con un solo cobro
 * pendiente, todo el saldo (el último absorbe el sobrante de centavos y la suma es exacta). Es la misma fórmula del
 * backend (`montoDeCobroEnCentavos`); las dos pruebas usan la misma tabla de casos.
 * @param {number} saldoCentavos - total menos lo ya cobrado.
 * @param {number} pendientes - cobros que faltan, contando el que se registra.
 * @returns {number} centavos.
 */
export const montoPrevistoDeCobro = (saldoCentavos, pendientes) =>
  pendientes <= 1 ? saldoCentavos : Number(BigInt(saldoCentavos) / BigInt(pendientes))

/**
 * Los N espacios de cobro de la fila: los registrados (con su id, fecha y monto) y los pendientes con su monto
 * previsto, calculado como lo hará el backend.
 * @param {Object} fila
 * @returns {Array<{ numero: number, registrado: boolean, id?: number, fecha?: string, monto: string }>}
 */
export const espaciosDeCobro = (fila) => {
  const cobros = fila?.cobros ?? []
  const cantidad = cantidadDeCobros(fila)
  const espacios = cobros.map((c, i) => ({
    numero: i + 1,
    registrado: true,
    id: c.id,
    fecha: c.fecha,
    monto: c.monto,
  }))
  let saldo = saldoDeFila(fila)
  for (let numero = cobros.length + 1; numero <= cantidad; numero += 1) {
    const monto = montoPrevistoDeCobro(saldo, cantidad - numero + 1)
    saldo -= monto
    espacios.push({ numero, registrado: false, monto: centavosAMonto(monto) })
  }
  return espacios
}

/** @returns {boolean} true si todavía hay un cobro por registrar (faltan cobros y queda saldo). */
export const puedeRegistrarCobro = (fila) =>
  (fila?.cobros?.length ?? 0) < cantidadDeCobros(fila) && saldoDeFila(fila) > 0

/** @returns {Object|null} el último cobro registrado (el de fecha más reciente; la API los entrega por fecha e id). */
export const ultimoCobroDeFila = (fila) => fila?.cobros?.at(-1) ?? null

/**
 * Estado del cobro (rebanada 113): sin cobros es «por cobrar»; con la suma menor al «Honorario total + IVA», «parcial»;
 * con la suma igual al total, «cobrado». Es la única regla: tabla, tarjetas, filtros, totales y vista por año la usan.
 * @param {{ honorarios_total?: string, cobros?: Array<{ monto: string }> }} fila
 * @returns {'por_cobrar'|'parcial'|'cobrado'}
 */
export const estadoDeCobro = (fila) => {
  if (cobradoDeFila(fila) === 0) return 'por_cobrar'
  return saldoDeFila(fila) === 0 ? 'cobrado' : 'parcial'
}

const CHIPS_DE_COBRO = {
  por_cobrar: {
    etiqueta: 'Por cobrar',
    icon: 'schedule',
    color: 'dg-aviso-fondo',
    textColor: 'dg-aviso-texto',
  },
  parcial: {
    etiqueta: 'Cobro parcial',
    icon: 'timelapse',
    color: 'dg-aviso-fondo',
    textColor: 'dg-aviso-texto',
  },
  cobrado: {
    etiqueta: 'Cobrado',
    icon: 'check_circle',
    color: 'dg-exito-fondo',
    textColor: 'dg-exito',
  },
}

/** @returns {{ etiqueta: string, icon: string, color: string, textColor: string }} el chip del cobro de la fila. */
export const chipDeCobro = (fila) => CHIPS_DE_COBRO[estadoDeCobro(fila)]

/**
 * Texto del cobro: nunca solo color.
 * @returns {string} «Por cobrar», «Cobro parcial» o «Cobrado».
 */
export const etiquetaCobro = (fila) => chipDeCobro(fila).etiqueta

/**
 * Líneas cortas bajo el chip: sin cobros, en cuántos se dividirá (si son varios); en un cobro parcial el avance
 * «Cobro 1 de 2», cuánto se cobró y cuánto falta; en uno cobrado, cuántos cobros fueron. El detalle de cada cobro
 * está en el diálogo de cobros.
 * @returns {string[]}
 */
export const lineasDeCobro = (fila) => {
  const estado = estadoDeCobro(fila)
  const cantidad = cantidadDeCobros(fila)
  const registrados = fila?.cobros?.length ?? 0
  if (estado === 'parcial') {
    return [
      `Cobro ${registrados} de ${cantidad}`,
      `Cobrado ${formatearMonto(centavosAMonto(cobradoDeFila(fila)))}`,
      `Falta ${formatearMonto(centavosAMonto(saldoDeFila(fila)))}`,
    ]
  }
  if (estado === 'cobrado') return [registrados === 1 ? '1 cobro' : `${registrados} cobros`]
  return cantidad > 1 ? [`En ${cantidad} cobros`] : []
}

/** @returns {string} «Registrar cobro», o «Ver cobros» si la fila ya está cobrada del todo (solo se corrige). */
export const etiquetaAccionDeCobro = (fila) =>
  estadoDeCobro(fila) === 'cobrado' ? 'Ver cobros' : 'Registrar cobro'

/**
 * @param {string} periodo - AAAA-MM.
 * @returns {string} «Junio 2026».
 */
export const mesDePeriodo = (periodo) => {
  const [anio, mes] = String(periodo).split('-')
  return `${NOMBRES_DE_MESES[Number(mes) - 1]} ${anio}`
}

/**
 * Mes de hoy en hora local (nunca `new Date('AAAA-MM-DD')`, que se lee como UTC).
 * @param {Date} [hoy]
 * @returns {string} AAAA-MM.
 */
export const mesActual = (hoy = new Date()) =>
  `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`

const moverMes = (periodo, pasos) => {
  const [anio, mes] = periodo.split('-').map(Number)
  const indice = anio * 12 + (mes - 1) + pasos
  return `${Math.floor(indice / 12)}-${String((indice % 12) + 1).padStart(2, '0')}`
}

/** @param {string} periodo - AAAA-MM. @returns {string} el mes anterior, AAAA-MM. */
export const mesAnterior = (periodo) => moverMes(periodo, -1)

/** @param {string} periodo - AAAA-MM. @returns {string} el mes siguiente, AAAA-MM. */
export const mesSiguiente = (periodo) => moverMes(periodo, 1)

/**
 * @param {{ encargado_id: number, encargado_nombre: string }} fila
 * @param {string|number|null} sesionId - id de la sesión (en el store es texto).
 * @returns {string} «Tú» si la persona encargada es la sesión; si no, su nombre.
 */
export const encargadoDeFila = (fila, sesionId) =>
  sesionId !== null && sesionId !== undefined && Number(sesionId) === Number(fila.encargado_id)
    ? 'Tú'
    : fila.encargado_nombre

/**
 * @param {{ cliente_clave?: string|null, cliente_nombre: string }} fila
 * @returns {string} «CLAVE · Razón social», o solo la razón social si el cliente no tiene clave.
 */
export const clienteDeFila = (fila) =>
  fila.cliente_clave ? `${fila.cliente_clave} · ${fila.cliente_nombre}` : fila.cliente_nombre

// --- Formulario de alta y edición (rebanada 66d) ---
// Los montos del formulario son texto; las sumas se hacen en centavos enteros, nunca en flotante.

// Enteros sin comas, o con comas de miles solo en su lugar («80,000» sí; «8,0000» no); hasta 2 decimales.
const FORMATO_MONTO = /^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/
const MAX_CIFRAS_ENTERAS = 10
const MAX_CONCEPTO = 255
/** Máximo de caracteres de los comentarios (rebanada 110; el backend rechaza más). */
export const MAX_COMENTARIOS = 1000
const ANIO_MINIMO = 2000
const ANIO_MAXIMO = 2100

/**
 * Monto en texto a centavos enteros, sin pasar por flotante.
 * @param {string} texto - «80000», «80,000.3» o «80000.30» (las comas de miles son opcionales).
 * @returns {number|null} centavos; null si está vacío; NaN si no es un monto válido (máximo 2 decimales).
 */
export const montoACentavos = (texto) => {
  const limpio = String(texto ?? '').trim()
  if (limpio === '') return null
  if (!FORMATO_MONTO.test(limpio)) return NaN
  const [conComas, decimales = ''] = limpio.split('.')
  const enteros = conComas.replaceAll(',', '')
  if (enteros.length > MAX_CIFRAS_ENTERAS) return NaN
  return Number(enteros) * 100 + Number(decimales.padEnd(2, '0'))
}

/** @param {number} centavos @returns {string} texto con dos decimales (8000030 → «80000.30»). */
export const centavosAMonto = (centavos) =>
  `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, '0')}`

/**
 * Monto válido reescrito con comas de miles y dos decimales (80000 → «80,000.00»). Lo vacío o inválido
 * se devuelve igual, para que la validación lo marque.
 * @param {string} texto
 * @returns {string}
 */
export const formatearMontoEnCampo = (texto) => {
  const centavos = montoACentavos(texto)
  if (centavos === null || Number.isNaN(centavos)) return texto
  const [enteros, decimales] = centavosAMonto(centavos).split('.')
  return `${enteros.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${decimales}`
}

/**
 * Monto del campo tal como va a la API: sin comas y con dos decimales («80,000» → «80000.00»).
 * Lo vacío o inválido se devuelve igual.
 * @param {string} texto
 * @returns {string}
 */
export const montoParaApi = (texto) => {
  const centavos = montoACentavos(texto)
  return centavos === null || Number.isNaN(centavos) ? texto : centavosAMonto(centavos)
}

// Porcentajes del formulario: texto de 0 a 100 con hasta 2 decimales. Se trabajan en «centésimas de punto»
// (18.75 % = 1875) para sumar con enteros, nunca con flotantes.
const FORMATO_PORCENTAJE = /^\d{1,3}(\.\d{1,2})?$/
const CENTESIMAS_DE_100 = 10000
const CAMPOS_DE_PORCENTAJE_DEL_FORMULARIO = ['partEncargado', 'partEquipo', 'partAlex', 'partOtros']

/**
 * Porcentaje en texto a centésimas de punto, sin pasar por flotante.
 * @param {string} texto - «18.75», «5.5» o «100».
 * @returns {number|null} centésimas; null si está vacío; NaN si no es un porcentaje de 0 a 100 con máximo 2 decimales.
 */
export const porcentajeACentesimas = (texto) => {
  const limpio = String(texto ?? '').trim()
  if (limpio === '') return null
  if (!FORMATO_PORCENTAJE.test(limpio)) return NaN
  const [enteros, decimales = ''] = limpio.split('.')
  const centesimas = Number(enteros) * 100 + Number(decimales.padEnd(2, '0'))
  return centesimas <= CENTESIMAS_DE_100 ? centesimas : NaN
}

/** @param {number} centesimas @returns {string} texto con dos decimales (1875 → «18.75»). */
export const centesimasAPorcentaje = (centesimas) =>
  `${Math.floor(centesimas / 100)}.${String(centesimas % 100).padStart(2, '0')}`

/**
 * Porcentaje tal como va a la API, con dos decimales («18.7» → «18.70»). Lo vacío o inválido se devuelve igual.
 * @param {string} texto
 * @returns {string}
 */
export const porcentajeParaApi = (texto) => {
  const centesimas = porcentajeACentesimas(texto)
  return centesimas === null || Number.isNaN(centesimas) ? texto : centesimasAPorcentaje(centesimas)
}

/** Igual que `porcentajeParaApi`; es lo que se reescribe en el campo al salir de él. */
export const formatearPorcentajeEnCampo = (texto) => porcentajeParaApi(texto)

/**
 * Porcentaje de la API para mostrar («18.75» → «18.75 %»).
 * @param {string|null|undefined} texto
 * @returns {string} el porcentaje, o un guion si no hay uno válido.
 */
export const formatearPorcentaje = (texto) =>
  typeof texto === 'string' && FORMATO_PORCENTAJE.test(texto.trim())
    ? `${texto.trim()} %`
    : SIN_DATO

/**
 * Porcentaje real que representa un monto dentro de un total (rebanada 120), en centavos enteros con BigInt:
 * `monto × 100 / total` a dos decimales, con la mitad hacia arriba. Con total en 0 o montos inválidos no hay
 * porcentaje que mostrar y devuelve null (la pantalla pone un guion).
 * @param {string} montoTexto - «250.00».
 * @param {string} totalTexto - «1000.00».
 * @returns {string|null} «25.00»; null si no se puede calcular.
 */
export const porcentajeDeTotal = (montoTexto, totalTexto) => {
  const monto = montoACentavos(montoTexto)
  const total = montoACentavos(totalTexto)
  if (
    monto === null ||
    total === null ||
    Number.isNaN(monto) ||
    Number.isNaN(total) ||
    total === 0
  ) {
    return null
  }
  const centesimas = (BigInt(monto) * 10000n + BigInt(total) / 2n) / BigInt(total)
  return centesimasAPorcentaje(Number(centesimas))
}

/** @param {number} centesimas @returns {string} puntos sin ceros sobrantes (500 → «5», 250 → «2.5», 1 → «0.01»). */
export const formatearPuntos = (centesimas) =>
  centesimasAPorcentaje(centesimas).replace(/\.?0+$/, '')

/**
 * Pesos (en centavos) que da un porcentaje de un total: `total × porcentaje / 100` redondeado al centavo, con la
 * mitad hacia arriba. Es la misma regla del backend; usa BigInt para no perder centavos en totales grandes.
 * @param {number} totalCentavos
 * @param {number} centesimas - porcentaje en centésimas de punto.
 * @returns {number} centavos.
 */
export const pesoEnCentavos = (totalCentavos, centesimas) =>
  Number((BigInt(totalCentavos) * BigInt(centesimas) + 5000n) / 10000n)

/**
 * Copia del formulario con los montos y porcentajes en su forma de API, para comparar sin que «80000.00» y
 * «80,000.00» (o «81.2» y «81.20») cuenten como un cambio.
 * @param {Object} f - formulario.
 * @returns {Object}
 */
export const formularioComparable = (f) => {
  const copia = {
    ...f,
    total: montoParaApi(f.total),
    cantidadCobros: String(f.cantidadCobros ?? '').trim(),
  }
  for (const campo of CAMPOS_DE_PORCENTAJE_DEL_FORMULARIO)
    copia[campo] = porcentajeParaApi(f[campo])
  return copia
}

/**
 * Lo que queda del 100 % sin repartir, en centésimas de punto (negativo si los porcentajes lo pasan).
 * @param {string[]} porcentajes - los cuatro porcentajes del formulario (vacío cuenta como 0).
 * @returns {number|null} centésimas; null si alguno no es un porcentaje válido.
 */
export const sinAsignarEnCentesimas = (porcentajes) => {
  let repartido = 0
  for (const porcentaje of porcentajes) {
    const centesimas = porcentajeACentesimas(porcentaje)
    if (Number.isNaN(centesimas)) return null
    repartido += centesimas ?? 0
  }
  return CENTESIMAS_DE_100 - repartido
}

/** @returns {boolean} true si los porcentajes suman más de 100 %. */
export const sumaPasaDe100 = (porcentajes) => {
  const sinAsignar = sinAsignarEnCentesimas(porcentajes)
  return sinAsignar !== null && sinAsignar < 0
}

/**
 * Lo que de un honorario guardado queda sin repartir (rebanada 115), con la misma regla del formulario.
 * @param {Object} fila - con `honorarios_total` y los cuatro `pct_*`.
 * @returns {{ porcentaje: string, monto: string }|null} «10 %» y «100.00»; null si el reparto está completo o no es válido.
 */
export const sinAsignarDeFila = (fila) => {
  const restante = sinAsignarEnCentesimas([
    fila?.pct_encargado,
    fila?.pct_equipo,
    fila?.pct_alex,
    fila?.pct_otros,
  ])
  const total = montoACentavos(fila?.honorarios_total)
  if (restante === null || restante <= 0 || total === null || Number.isNaN(total)) return null
  return {
    porcentaje: `${formatearPuntos(restante)} %`,
    monto: centavosAMonto(pesoEnCentavos(total, restante)),
  }
}

/**
 * Minutos guardados a los dos campos del formulario.
 * @param {number|null} minutos
 * @returns {{ horas: string, minutos: string }} vacíos si no hay tiempo.
 */
export const tiempoDeMinutos = (minutos) =>
  Number.isInteger(minutos) && minutos >= 0
    ? { horas: String(Math.floor(minutos / 60)), minutos: String(minutos % 60) }
    : { horas: '', minutos: '' }

/**
 * Horas y minutos del formulario a `minutos_trabajo` (h·60 + min).
 * @param {string} horas
 * @param {string} minutos - de 0 a 59.
 * @returns {number|null} minutos; null si ambos están vacíos; NaN si alguno no es válido.
 */
export const minutosDeTiempo = (horas, minutos) => {
  const h = String(horas ?? '').trim()
  const m = String(minutos ?? '').trim()
  if (h === '' && m === '') return null
  if ((h !== '' && !/^\d{1,4}$/.test(h)) || (m !== '' && !/^\d{1,2}$/.test(m))) return NaN
  if (Number(m || 0) > 59) return NaN
  return Number(h || 0) * 60 + Number(m || 0)
}

/**
 * Estado inicial del formulario: la fila al editar, o vacío (con el mes que se está viendo) al dar de alta.
 * @param {Object|null} fila - fila de la API.
 * @param {string} periodoVisto - AAAA-MM del mes que se muestra.
 */
export const formularioDeHonorario = (fila, periodoVisto) => {
  const [anio, mes] = String(fila ? fila.periodo : periodoVisto).split('-')
  const tiempo = tiempoDeMinutos(fila?.minutos_trabajo)
  return {
    anio,
    mes,
    encargadoId: fila?.encargado_id ?? null,
    clienteId: fila?.cliente_id ?? null,
    casoId: fila?.caso_id ?? null,
    concepto: fila?.concepto ?? '',
    total: fila?.honorarios_total ?? '',
    cantidadCobros: String(fila?.cantidad_cobros ?? 1),
    partEncargado: fila?.pct_encargado ?? '',
    partEquipo: fila?.pct_equipo ?? '',
    partAlex: fila?.pct_alex ?? '',
    partOtros: fila?.pct_otros ?? '',
    horas: tiempo.horas,
    minutos: tiempo.minutos,
    fechaInicio: fechaParaFormulario(fila?.fecha_inicio),
    fechaFin: fechaParaFormulario(fila?.fecha_fin),
    factura: fila?.factura === true,
    comentarios: fila?.comentarios ?? '',
  }
}

const aMontoDeApi = (texto) => centavosAMonto(montoACentavos(texto) ?? 0)
const aPorcentajeDeApi = (texto) => centesimasAPorcentaje(porcentajeACentesimas(texto) ?? 0)

/** Fecha del formulario (DD-MM-AAAA) a AAAA-MM-DD; vacía → null. */
const fechaOpcionalDeApi = (texto) =>
  String(texto ?? '').trim() === '' ? null : fechaADominioBackend(texto)

/** Formulario ya válido a los campos de la API (monto y porcentajes con dos decimales, fecha AAAA-MM-DD, minutos o null). */
const valoresDeApi = (f) => ({
  periodo: `${String(f.anio).trim()}-${f.mes}`,
  encargado_id: f.encargadoId,
  cliente_id: f.clienteId,
  caso_id: f.casoId,
  concepto: String(f.concepto).trim(),
  honorarios_total: aMontoDeApi(f.total),
  cantidad_cobros: Number(String(f.cantidadCobros ?? 1).trim()),
  pct_encargado: aPorcentajeDeApi(f.partEncargado),
  pct_equipo: aPorcentajeDeApi(f.partEquipo),
  pct_alex: aPorcentajeDeApi(f.partAlex),
  pct_otros: aPorcentajeDeApi(f.partOtros),
  minutos_trabajo: minutosDeTiempo(f.horas, f.minutos),
  fecha_inicio: fechaOpcionalDeApi(f.fechaInicio),
  fecha_fin: fechaOpcionalDeApi(f.fechaFin),
  factura: f.factura === true,
  comentarios: String(f.comentarios ?? '').trim() === '' ? null : String(f.comentarios).trim(),
})

/** @returns {Object} cuerpo del POST /honorarios con todos los campos del formulario. */
export const datosDeAlta = (f) => valoresDeApi(f)

/**
 * Solo lo que cambió respecto a la fila guardada, para el PATCH.
 * @param {Object} fila - fila de la API que se edita.
 * @param {Object} f - formulario ya validado.
 * @returns {Object} campo → valor nuevo; vacío si nada cambió.
 */
export const cambiosDeHonorario = (fila, f) => {
  const nuevos = valoresDeApi(f)
  const guardados = valoresDeApi(formularioDeHonorario(fila, ''))
  const cambios = {}
  for (const campo of Object.keys(nuevos)) {
    if (nuevos[campo] !== guardados[campo]) cambios[campo] = nuevos[campo]
  }
  return cambios
}

/** Máximo de cobros en que se divide un honorario. */
export const MAX_COBROS = 12

/** @returns {number|null} la cantidad de cobros del formulario si es un entero de 1 a 12; si no, null. */
const cantidadDelFormulario = (texto) => {
  const limpio = String(texto ?? '').trim()
  if (!/^\d{1,2}$/.test(limpio)) return null
  const cantidad = Number(limpio)
  return cantidad >= 1 && cantidad <= MAX_COBROS ? cantidad : null
}

/**
 * Revisa el total y la cantidad de cobros del formulario contra los cobros ya registrados (las mismas reglas que el
 * backend): el total no baja de lo cobrado, la cantidad no baja de los cobros registrados y no queda saldo sin un
 * cobro donde registrarlo ni cobros pendientes sin saldo. Solo se revisa si cambia el total o la cantidad.
 * @param {Object} fila - fila guardada con sus cobros.
 * @param {number} cantidad - cantidad de cobros del formulario.
 * @param {number} totalCentavos - total del formulario.
 * @returns {{ campo: 'total'|'cantidadCobros', mensaje: string }|null}
 */
const errorDeEsquemaDeCobros = (fila, cantidad, totalCentavos) => {
  const cambiaTotal = totalCentavos !== (montoACentavos(fila.honorarios_total) || 0)
  const cambiaCantidad = cantidad !== cantidadDeCobros(fila)
  if (!cambiaTotal && !cambiaCantidad) return null
  const cobrado = cobradoDeFila(fila)
  const registrados = fila.cobros?.length ?? 0
  const campo = cambiaCantidad ? 'cantidadCobros' : 'total'
  const textoCobros = registrados === 1 ? '1 cobro registrado' : `${registrados} cobros registrados`
  const pesos = (centavos) => formatearMonto(centavosAMonto(centavos))
  if (cambiaTotal && totalCentavos < cobrado) {
    return {
      campo: 'total',
      mensaje: `El total es menor que lo ya cobrado (${pesos(cobrado)}). Escribe un total igual o mayor, o quita antes algún cobro.`,
    }
  }
  if (registrados === 0) return null
  if (cantidad < registrados) {
    return {
      campo: 'cantidadCobros',
      mensaje: `Ya hay ${textoCobros}. Escribe ${registrados} o más, o quita antes los últimos cobros.`,
    }
  }
  if (registrados >= cantidad && cobrado < totalCentavos) {
    return {
      campo,
      mensaje: `Con ${textoCobros} quedarían ${pesos(totalCentavos - cobrado)} por cobrar y ningún cobro para registrarlos. Sube «Cobros» a ${registrados + 1} o más, o deja el total en ${pesos(cobrado)}.`,
    }
  }
  if (registrados < cantidad && cobrado >= totalCentavos) {
    return {
      campo,
      mensaje: `Con lo ya cobrado (${pesos(cobrado)}) el honorario quedaría cobrado completo y aún tendría cobros pendientes. Deja «Cobros» en ${registrados} o quita antes el último cobro.`,
    }
  }
  return null
}

/**
 * Todos los errores del formulario de una vez, por campo ({} si está bien). Mensajes en tú.
 * @param {Object} f - formulario.
 * @param {Object|null} [fila] - fila guardada que se edita (con sus cobros); null en el alta.
 */
export const erroresDeHonorario = (f, fila = null) => {
  const errores = {}
  if (Number.isNaN(minutosDeTiempo(f.horas, f.minutos))) {
    errores.tiempo = 'Escribe horas y minutos con números enteros. Los minutos van de 0 a 59.'
  }
  const anio = Number(f.anio)
  if (!/^\d{4}$/.test(String(f.anio).trim()) || anio < ANIO_MINIMO || anio > ANIO_MAXIMO) {
    errores.anio = `Escribe un año de 4 cifras entre ${ANIO_MINIMO} y ${ANIO_MAXIMO}.`
  }
  if (f.encargadoId === null) errores.encargadoId = 'Elige la persona encargada.'
  if (f.clienteId === null) errores.clienteId = 'Elige un cliente del catálogo.'
  const concepto = String(f.concepto).trim()
  if (concepto === '') errores.concepto = 'Escribe el concepto del trabajo.'
  else if (concepto.length > MAX_CONCEPTO) {
    errores.concepto = `El concepto no debe superar los ${MAX_CONCEPTO} caracteres.`
  }

  const MENSAJE_MONTO = 'Escribe un monto de cero o más, con máximo 2 decimales.'
  if (montoACentavos(f.total) === null) errores.total = 'Escribe los honorarios totales.'
  else if (Number.isNaN(montoACentavos(f.total))) errores.total = MENSAJE_MONTO
  const cantidad = cantidadDelFormulario(f.cantidadCobros)
  if (cantidad === null) errores.cantidadCobros = `Escribe un número entero de 1 a ${MAX_COBROS}.`
  const totalCentavos = montoACentavos(f.total)
  if (fila && cantidad !== null && totalCentavos !== null && !Number.isNaN(totalCentavos)) {
    const esquema = errorDeEsquemaDeCobros(fila, cantidad, totalCentavos)
    if (esquema) errores[esquema.campo] = esquema.mensaje
  }
  const MENSAJE_PORCENTAJE = 'Escribe un porcentaje de 0 a 100, con máximo 2 decimales.'
  const porcentajes = CAMPOS_DE_PORCENTAJE_DEL_FORMULARIO.map((campo) => f[campo])
  for (const campo of CAMPOS_DE_PORCENTAJE_DEL_FORMULARIO) {
    if (Number.isNaN(porcentajeACentesimas(f[campo]))) errores[campo] = MENSAJE_PORCENTAJE
  }
  if (sumaPasaDe100(porcentajes)) {
    errores.reparto =
      'Los porcentajes suman más de 100 %. Baja alguno para que la suma no pase de 100 %.'
  }

  // Fecha de inicio y final (110): opcionales, sin el tope de «hasta hoy»; la final no va antes de la de inicio.
  const MENSAJE_FECHA = 'Escribe una fecha real con el formato DD-MM-AAAA o déjala vacía.'
  for (const campo of ['fechaInicio', 'fechaFin']) {
    if (String(f[campo] ?? '').trim() !== '' && fechaADominioBackend(f[campo]) === null) {
      errores[campo] = MENSAJE_FECHA
    }
  }
  const inicio = fechaOpcionalDeApi(f.fechaInicio)
  const fin = fechaOpcionalDeApi(f.fechaFin)
  if (!errores.fechaFin && inicio && fin && fin < inicio) {
    errores.fechaFin =
      'La fecha final es anterior a la de inicio. Elige una fecha igual o posterior.'
  }
  if (String(f.comentarios ?? '').trim().length > MAX_COMENTARIOS) {
    errores.comentarios = `Los comentarios no deben superar los ${MAX_COMENTARIOS} caracteres.`
  }
  return errores
}

const CAMPO_POR_NOMBRE_DE_API = {
  periodo: 'anio',
  encargado_id: 'encargadoId',
  cliente_id: 'clienteId',
  caso_id: 'casoId',
  concepto: 'concepto',
  honorarios_total: 'total',
  cantidad_cobros: 'cantidadCobros',
  pct_encargado: 'partEncargado',
  pct_equipo: 'partEquipo',
  pct_alex: 'partAlex',
  pct_otros: 'partOtros',
  minutos_trabajo: 'tiempo',
  fecha_inicio: 'fechaInicio',
  fecha_fin: 'fechaFin',
  factura: 'factura',
  comentarios: 'comentarios',
}

/**
 * Campo del formulario al que se refiere un error del backend («… sobre el campo X: …»), o null.
 * El error de suma de porcentajes nombra los cuatro campos y va al reparto.
 * @param {string} mensaje
 * @returns {string|null}
 */
export const campoDeHonorarioConError = (mensaje) => {
  const sobre = /sobre el campo ([a-z0-9_]+)(,| y )?/.exec(String(mensaje ?? ''))
  if (!sobre) return null
  if (sobre[2] && sobre[1].startsWith('pct_')) return 'reparto'
  return CAMPO_POR_NOMBRE_DE_API[sobre[1]] ?? null
}

/** @returns {boolean} true si la sesión puede dar de alta filas (nivel `edicion`). */
export const puedeAgregarHonorario = (sesion) =>
  nivelEn(sesion, 'seguimiento', 'honorarios') === 'edicion'

/**
 * Opciones del select de encargado con la persona actual de la fila: al editar se muestra su nombre aunque la
 * lista no haya cargado o ya no la incluya (nunca el id numérico).
 * @param {Array<{ value: number, label: string }>} opciones - lista cargada.
 * @param {Object|null} fila - fila que se edita; null en el alta.
 * @param {number|null} encargadoId - encargado elegido ahora en el formulario.
 */
export const conEncargadoActual = (opciones, fila, encargadoId) => {
  if (!fila || encargadoId !== fila.encargado_id) return opciones
  if (opciones.some((opcion) => opcion.value === encargadoId)) return opciones
  return [...opciones, { value: encargadoId, label: fila.encargado_nombre }]
}

/**
 * Clientes para el selector de Recepción de documentos (`{ id, clave, razonSocial, rfc }`). Al editar, el
 * cliente de la fila sale aunque la lista no lo traiga (p. ej. inactivo), para no perder el valor.
 * @param {Array<{ id: number, clave: string|null, nombre: string, rfc?: string|null }>} [clientes] - opciones de la API.
 * @param {Object|null} fila - fila que se edita; null en el alta.
 * @param {number|null} clienteId - cliente elegido ahora en el formulario.
 */
export const clientesParaSelector = (clientes, fila, clienteId) => {
  const lista = (clientes ?? []).map((c) => ({
    id: c.id,
    clave: c.clave ?? null,
    razonSocial: c.nombre,
    rfc: c.rfc ?? null,
  }))
  if (fila && clienteId === fila.cliente_id && !lista.some((c) => c.id === clienteId)) {
    lista.push({
      id: clienteId,
      clave: fila.cliente_clave ?? null,
      razonSocial: fila.cliente_nombre,
      rfc: null,
    })
  }
  return lista
}

/** @returns {boolean} true si se eligió un cliente distinto del anterior (el mismo cliente no cambia el caso). */
export const clienteCambio = (anterior, nuevo) => (anterior ?? null) !== (nuevo ?? null)

// --- Cobros, filtros y borrado (rebanada 66e; cobros con monto desde la 113, en partes iguales desde la 114) ---

/** @param {Date} [hoy] @returns {string} fecha local de hoy en DD-MM-AAAA (nunca `new Date('AAAA-MM-DD')`). */
export const fechaDeHoy = (hoy = new Date()) =>
  `${String(hoy.getDate()).padStart(2, '0')}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${hoy.getFullYear()}`

/** Mensaje cuando la fecha de un cobro es posterior a hoy. */
export const MENSAJE_FECHA_COBRO_FUTURA =
  'La fecha de cobro no puede ser posterior a hoy. Elige la fecha en que se cobró, hoy o antes.'

/**
 * @param {string} fecha - fecha del formulario, DD-MM-AAAA (vacía o irreal no cuenta como futura).
 * @param {Date} [hoy]
 * @returns {boolean} true si es posterior a hoy (comparación de texto AAAA-MM-DD en hora local).
 */
export const fechaCobroFutura = (fecha, hoy = new Date()) => {
  const texto = String(fecha ?? '').trim()
  const iso = texto === '' ? null : fechaADominioBackend(texto)
  return iso !== null && iso > fechaADominioBackend(fechaDeHoy(hoy))
}

/**
 * Errores de un cobro (rebanada 114), por campo ({} si está bien): solo la fecha, que es real y no posterior a hoy. El
 * monto no se captura: lo calcula el sistema.
 * @param {{ fecha: string }} valores - fecha en DD-MM-AAAA.
 * @param {Date} [hoy]
 * @returns {{ fecha?: string }}
 */
export const erroresDeCobro = ({ fecha }, hoy = new Date()) => {
  const errores = {}
  const textoFecha = String(fecha ?? '').trim()
  if (textoFecha === '') errores.fecha = 'Escribe la fecha del cobro con el formato DD-MM-AAAA.'
  else if (fechaADominioBackend(textoFecha) === null) {
    errores.fecha = 'Escribe una fecha real con el formato DD-MM-AAAA.'
  } else if (fechaCobroFutura(textoFecha, hoy)) errores.fecha = MENSAJE_FECHA_COBRO_FUTURA
  return errores
}

/** @returns {{ fecha: string }} cuerpo del POST o PATCH de un cobro (fecha AAAA-MM-DD; sin monto). */
export const datosDeCobro = ({ fecha }) => ({ fecha: fechaADominioBackend(fecha) })

/**
 * Campo del diálogo de cobros al que se refiere un error del backend («… sobre el campo fecha: …»), o null. Los demás
 * errores (sin cobros disponibles, no es el último…) se muestran como aviso del diálogo.
 * @param {string} mensaje
 * @returns {'fecha'|null}
 */
export const campoDeCobroConError = (mensaje) =>
  /sobre el campo fecha:/.test(String(mensaje ?? '')) ? 'fecha' : null

/**
 * Para el `options` de `q-date`: solo hoy y días anteriores.
 * @param {string} dia - día del calendario en AAAA/MM/DD.
 * @param {Date} [hoy]
 * @returns {boolean}
 */
export const diaPermitidoParaCobro = (dia, hoy = new Date()) =>
  dia.replaceAll('/', '-') <= fechaADominioBackend(fechaDeHoy(hoy))

/**
 * Para el `options` del `q-date` de la fecha final: desde el día de inicio en adelante. Sin inicio válido no
 * bloquea nada (al guardar se valida igual).
 * @param {string} dia - día del calendario en AAAA/MM/DD.
 * @param {string} fechaInicio - fecha de inicio del formulario, DD-MM-AAAA (puede estar vacía).
 * @returns {boolean}
 */
export const diaPermitidoParaFechaFin = (dia, fechaInicio) => {
  const inicio = fechaOpcionalDeApi(fechaInicio)
  return inicio === null || dia.replaceAll('/', '-') >= inicio
}

/** @returns {string} «Factura» o «Sin factura»: el texto nunca depende del color. */
export const etiquetaFactura = (factura) => (factura === true ? 'Factura' : 'Sin factura')

/** @param {string|null|undefined} fecha - AAAA-MM-DD. @returns {string} DD-MM-AAAA, o un guion si no hay fecha. */
export const fechaDeTrabajo = (fecha) => fechaParaFormulario(fecha) || SIN_DATO

/** @param {string|null|undefined} fecha - DD-MM-AAAA. @returns {string} DD-MM-AA para las celdas angostas; lo que no es fecha queda igual. */
export const fechaCorta = (fecha) =>
  String(fecha ?? '').replace(/^(\d{2}-\d{2}-)\d{2}(\d{2})$/, '$1$2')

/**
 * @returns {boolean} true si la sesión puede abrir los cobros de la fila (nivel `edicion`). También en una fila ya
 * cobrada, para corregir o quitar un cobro.
 */
export const admiteGestionarCobros = (sesion) =>
  nivelEn(sesion, 'seguimiento', 'honorarios') === 'edicion'

/**
 * @param {Object[]} filas
 * @param {{ encargado: number|'todos', cobro: 'todos'|'por_cobrar'|'cobrados' }} filtros
 * @returns {Object[]} las filas que cumplen los dos filtros.
 */
export const filtrarFilas = (filas, { encargado, cobro }) =>
  filas.filter((fila) => {
    if (encargado !== 'todos' && fila.encargado_id !== encargado) return false
    if (cobro === 'por_cobrar') return estadoDeCobro(fila) !== 'cobrado'
    if (cobro === 'cobrados') return estadoDeCobro(fila) === 'cobrado'
    return true
  })

/** @returns {boolean} true si algún filtro es distinto de «todos». */
export const hayFiltrosActivos = ({ encargado, cobro }) =>
  encargado !== 'todos' || cobro !== 'todos'

/**
 * Opciones del filtro de encargado: «Todos» y las personas encargadas de las filas cargadas («Tú» para la sesión).
 * @param {Object[]} filas
 * @param {string|number|null} sesionId
 * @returns {Array<{ value: number|'todos', label: string }>}
 */
export const opcionesDeEncargado = (filas, sesionId) => {
  const porId = new Map()
  for (const fila of filas) {
    if (!porId.has(fila.encargado_id)) {
      porId.set(fila.encargado_id, {
        value: fila.encargado_id,
        label: encargadoDeFila(fila, sesionId),
      })
    }
  }
  const personas = [...porId.values()].sort((a, b) => {
    if (a.label === 'Tú') return -1
    if (b.label === 'Tú') return 1
    return a.label.localeCompare(b.label, 'es')
  })
  return [{ value: 'todos', label: 'Todos' }, ...personas]
}

const CAMPOS_DE_MONTO = [
  'honorarios_total',
  'participacion_encargado',
  'participacion_equipo',
  'participacion_alex',
  'participacion_otros',
]

/**
 * Totales de las filas dadas: montos en centavos enteros (nunca flotante) y minutos.
 * @param {Object[]} filas
 * @returns {Object} misma forma que `totales` del servidor.
 */
export const totalesDeFilas = (filas) => {
  const totales = {}
  for (const campo of CAMPOS_DE_MONTO) {
    const centavos = filas.reduce((suma, fila) => suma + (montoACentavos(fila[campo]) || 0), 0)
    totales[campo] = centavosAMonto(centavos)
  }
  totales.minutos_trabajo = filas.reduce((suma, fila) => suma + (fila.minutos_trabajo ?? 0), 0)
  return totales
}

// --- Vista por año (rebanada 66f) ---

/**
 * Suma, en centavos enteros, lo que falta por cobrar de las filas (el saldo real: total menos lo ya cobrado).
 * @param {Object[]} filas
 * @returns {number} centavos por cobrar.
 */
export const porCobrarEnCentavos = (filas) =>
  filas.reduce((suma, fila) => suma + saldoDeFila(fila), 0)

/**
 * Suma, en centavos enteros, lo ya cobrado de las filas.
 * @param {Object[]} filas
 * @returns {number} centavos cobrados.
 */
export const cobradoEnCentavos = (filas) =>
  filas.reduce((suma, fila) => suma + cobradoDeFila(fila), 0)

/** @param {number} cantidad @returns {string} «1 trabajo» o «4 trabajos». */
export const etiquetaTrabajos = (cantidad) =>
  cantidad === 1 ? '1 trabajo' : `${cantidad} trabajos`

/**
 * Encabezado de un mes en dos partes, para pintar «Por cobrar» aparte. Nunca depende solo del color.
 * @param {Object[]} filas - filas visibles del mes.
 * @param {boolean} hayFiltros - si hay filtros activos (cambia el texto de un mes sin filas).
 * @returns {{ resumen: string, porCobrar: string|null }} `porCobrar` es «Por cobrar $80,000.00» o null.
 */
export const partesDelDetalleDeMes = (filas, hayFiltros) => {
  if (filas.length === 0) {
    return {
      resumen: hayFiltros ? 'Ningún honorario coincide con los filtros' : 'Sin honorarios',
      porCobrar: null,
    }
  }
  const total = formatearMonto(totalesDeFilas(filas).honorarios_total)
  const porCobrar = porCobrarEnCentavos(filas)
  const base = `${etiquetaTrabajos(filas.length)} · ${total}`
  if (porCobrar > 0) {
    return { resumen: base, porCobrar: `Por cobrar ${formatearMonto(centavosAMonto(porCobrar))}` }
  }
  return { resumen: `${base} · Todo cobrado`, porCobrar: null }
}

/**
 * Texto del encabezado de un mes, después de su nombre. Nunca depende solo del color.
 * @param {Object[]} filas - filas visibles del mes.
 * @param {boolean} hayFiltros - si hay filtros activos (cambia el texto de un mes sin filas).
 * @returns {string} «4 trabajos · $230,000.00 · Por cobrar $80,000.00», «… · Todo cobrado» o el texto de mes vacío.
 */
export const detalleDeMes = (filas, hayFiltros) => {
  const { resumen, porCobrar } = partesDelDetalleDeMes(filas, hayFiltros)
  return porCobrar ? `${resumen} · ${porCobrar}` : resumen
}

/**
 * Meses con algo por cobrar entre las filas visibles con los filtros dados.
 * @param {Array<{ periodo: string, honorarios: Object[] }>} meses - meses del año tal como llegan de la API.
 * @param {{ encargado: number|'todos', cobro: 'todos'|'por_cobrar'|'cobrados' }} filtros
 * @returns {string[]} periodos AAAA-MM.
 */
export const mesesConPorCobrar = (meses, filtros) =>
  meses
    .filter((mes) => porCobrarEnCentavos(filtrarFilas(mes.honorarios, filtros)) > 0)
    .map((mes) => mes.periodo)

/**
 * Meses que empiezan abiertos: el actual si se ve el año en curso; ninguno en otro año.
 * @param {number} anio - año que se ve.
 * @param {Date} [hoy]
 * @returns {string[]} periodos AAAA-MM.
 */
export const mesesAbiertosPorOmision = (anio, hoy = new Date()) =>
  hoy.getFullYear() === anio ? [mesActual(hoy)] : []

/**
 * Mes por omisión del formulario de alta: el último que la persona abrió en este año; si no, el mes actual
 * (año en curso) o enero del año que se ve.
 * @param {number} anio - año que se ve.
 * @param {string|null} ultimoMesAbierto - AAAA-MM, o null.
 * @param {Date} [hoy]
 * @returns {string} AAAA-MM.
 */
export const periodoParaAlta = (anio, ultimoMesAbierto, hoy = new Date()) => {
  if (ultimoMesAbierto && ultimoMesAbierto.startsWith(`${anio}-`)) return ultimoMesAbierto
  return hoy.getFullYear() === anio ? mesActual(hoy) : `${anio}-01`
}

/**
 * Búsqueda en un select con `use-input`: ignora acentos, mayúsculas y espacios de los bordes.
 * @param {Array<{ value: *, label: string }>} opciones
 * @param {string} texto - lo escrito en el campo.
 * @returns {Array} las opciones cuyo texto contiene lo escrito; todas si no se escribió nada.
 */
export const filtrarOpcionesPorTexto = (opciones, texto) => {
  const limpiar = (valor) =>
    String(valor)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('es')
  const buscado = limpiar(texto ?? '').trim()
  return buscado ? opciones.filter((opcion) => limpiar(opcion.label).includes(buscado)) : opciones
}

/**
 * Iniciales para el círculo de una persona: las de las dos primeras palabras, en mayúsculas y con acentos.
 * @param {string|null|undefined} nombre
 * @returns {string} «AL» para «ana lópez»; «T» para «Tú»; «?» si no hay nombre.
 */
export const inicialesDeNombre = (nombre) => {
  const palabras = String(nombre ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (palabras.length === 0) return '?'
  return palabras
    .slice(0, 2)
    .map((palabra) => Array.from(palabra)[0])
    .join('')
    .toLocaleUpperCase('es')
}
