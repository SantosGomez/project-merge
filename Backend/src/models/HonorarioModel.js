const { query, conTransaccion } = require('../config/db');

/**
 * Honorarios por mes (rebanada 66b). Los montos son DECIMAL en la base y salen como texto con dos
 * decimales; las sumas se hacen en centavos enteros para no arrastrar errores de punto flotante.
 *
 * Desde la 109 las participaciones se guardan como PORCENTAJE (`pct_*`, DECIMAL(5,2)) del total con IVA. Los pesos
 * de cada participación no se guardan: se calculan al leer, en centavos enteros, como
 * `centavos(total) * centésimas(pct) / 10000` redondeado al centavo (la mitad sube). Como cada participación se
 * redondea por separado, la suma de los pesos puede pasar del total por uno o dos centavos; el «sin asignar» se
 * calcula siempre con los porcentajes. Las columnas `participacion_*` en pesos ya no se leen ni se escriben.
 *
 * Desde la 113 el cobro son filas de `honorario_cobros` (fecha y monto): cada honorario sale con `cobros` y `cobrado`
 * (la suma, en centavos enteros). Desde la 114 el honorario se divide en `cantidad_cobros` (N, de 1 a 12) y el monto de
 * cada cobro no se captura: es el saldo entre los cobros que faltan, truncado al centavo, y el último cobro toma todo
 * el saldo (así los cobros suman exactamente el total). Todo cobro se registra dentro de una transacción con el
 * honorario bloqueado (`FOR UPDATE`), así dos cobros simultáneos nunca pasan de N ni del total. Las columnas
 * `fecha_cobro`, `fecha_cobro_1` y `fecha_cobro_2` quedan sin uso.
 */

const LONGITUD_DESCRIPCION_CASO = 80;

const SELECCION = `
  SELECT h.id,
         DATE_FORMAT(h.periodo, '%Y-%m-%d') AS periodo,
         h.encargado_id,
         u.nombre AS encargado_nombre,
         h.cliente_id,
         c.clave AS cliente_clave,
         c.nombre AS cliente_nombre,
         h.caso_id,
         ca.descripcion AS caso_descripcion,
         h.concepto,
         h.honorarios_total,
         h.cantidad_cobros,
         h.pct_encargado,
         h.pct_equipo,
         h.pct_alex,
         h.pct_otros,
         h.minutos_trabajo,
         DATE_FORMAT(h.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
         DATE_FORMAT(h.fecha_fin, '%Y-%m-%d') AS fecha_fin,
         h.factura,
         h.comentarios,
         h.creado_por
  FROM honorarios h
  INNER JOIN usuarios u ON u.id = h.encargado_id
  INNER JOIN clientes c ON c.id = h.cliente_id
  LEFT JOIN casos ca ON ca.id = h.caso_id`;

const CAMPOS_DE_PORCENTAJE = ['pct_encargado', 'pct_equipo', 'pct_alex', 'pct_otros'];
/** Cada porcentaje y el peso calculado que le corresponde en la API. */
const PESO_DE_PORCENTAJE = {
  pct_encargado: 'participacion_encargado',
  pct_equipo: 'participacion_equipo',
  pct_alex: 'participacion_alex',
  pct_otros: 'participacion_otros',
};
/** Montos en pesos que se suman en los totales (los porcentajes no se suman). */
const CAMPOS_DE_MONTO = ['honorarios_total', ...Object.values(PESO_DE_PORCENTAJE)];

/** @returns {number} Centavos que representa un monto en texto («80000.30» → 8000030). */
function aCentavos(texto) {
  const [enteros, decimales = ''] = String(texto).split('.');
  return Number(enteros) * 100 + Number(decimales.padEnd(2, '0').slice(0, 2));
}

/** @returns {string} Texto con dos decimales para una cantidad de centavos (8000030 → «80000.30»). */
function centavosATexto(centavos) {
  return `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, '0')}`;
}

/** @returns {number} Centavos de `porcentaje` (texto, hasta 2 decimales) por ciento de `totalCentavos`, redondeado al centavo. */
function pesoEnCentavos(totalCentavos, porcentaje) {
  const producto = BigInt(totalCentavos) * BigInt(aCentavos(porcentaje));
  return Number((producto + 5000n) / 10000n);
}

/**
 * Monto del siguiente cobro (rebanada 114): el saldo entre los cobros que faltan, truncado al centavo; con un solo
 * cobro pendiente, todo el saldo (así el último absorbe el sobrante de centavos y la suma es exacta). La misma
 * fórmula vive en `montoPrevistoDeCobro` del frontend; ambas se prueban con la misma tabla de casos.
 * @param {number} saldoCentavos - total menos lo ya cobrado.
 * @param {number} pendientes - cobros que faltan, contando el que se registra (N menos los registrados).
 * @returns {number} centavos.
 */
function montoDeCobroEnCentavos(saldoCentavos, pendientes) {
  if (pendientes <= 1) return saldoCentavos;
  return Number(BigInt(saldoCentavos) / BigInt(pendientes));
}

/** Deja la fila lista para la API: porcentajes y pesos calculados con dos decimales y descripción del caso breve. */
function aFilaDeApi(fila) {
  const salida = { ...fila, factura: Boolean(fila.factura) };
  salida.honorarios_total = centavosATexto(aCentavos(fila.honorarios_total));
  salida.cantidad_cobros = Number(fila.cantidad_cobros);
  const totalCentavos = aCentavos(salida.honorarios_total);
  for (const campo of CAMPOS_DE_PORCENTAJE) {
    salida[campo] = centavosATexto(aCentavos(fila[campo]));
    salida[PESO_DE_PORCENTAJE[campo]] = centavosATexto(pesoEnCentavos(totalCentavos, salida[campo]));
  }
  const descripcion = fila.caso_descripcion;
  salida.caso_descripcion =
    descripcion && descripcion.length > LONGITUD_DESCRIPCION_CASO
      ? `${descripcion.slice(0, LONGITUD_DESCRIPCION_CASO - 1)}…`
      : (descripcion ?? null);
  return salida;
}

/** Suma montos (en centavos enteros) y minutos de filas ya listas para la API. */
function sumarFilas(honorarios) {
  const centavos = Object.fromEntries(CAMPOS_DE_MONTO.map((campo) => [campo, 0]));
  let minutos = 0;
  for (const fila of honorarios) {
    for (const campo of CAMPOS_DE_MONTO) centavos[campo] += aCentavos(fila[campo]);
    minutos += fila.minutos_trabajo ?? 0;
  }
  const totales = Object.fromEntries(CAMPOS_DE_MONTO.map((campo) => [campo, centavosATexto(centavos[campo])]));
  return { ...totales, minutos_trabajo: minutos };
}

/**
 * Agrega `cobros` (`{ id, fecha, monto }`, por fecha) y `cobrado` a filas ya listas para la API, con una sola consulta.
 * @param {Object[]} filas
 * @returns {Promise<Object[]>} las mismas filas.
 */
async function conCobros(filas) {
  const porHonorario = new Map(filas.map((fila) => [fila.id, []]));
  if (filas.length > 0) {
    const marcas = filas.map(() => '?').join(', ');
    const cobros = await query(
      `SELECT id, honorario_id, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, monto
         FROM honorario_cobros WHERE honorario_id IN (${marcas}) ORDER BY fecha, id`,
      filas.map((fila) => fila.id),
    );
    for (const cobro of cobros) {
      porHonorario.get(cobro.honorario_id).push({
        id: cobro.id,
        fecha: cobro.fecha,
        monto: centavosATexto(aCentavos(cobro.monto)),
      });
    }
  }
  for (const fila of filas) {
    fila.cobros = porHonorario.get(fila.id);
    fila.cobrado = centavosATexto(fila.cobros.reduce((suma, cobro) => suma + aCentavos(cobro.monto), 0));
  }
  return filas;
}

/**
 * Filas de un mes y sus totales.
 * @param {string} periodo - Primer día del mes, `AAAA-MM-01`.
 * @returns {Promise<{ honorarios: Object[], totales: Object }>}
 */
async function listarDelMes(periodo) {
  const filas = await query(`${SELECCION} WHERE h.periodo = ? ORDER BY h.id`, [periodo]);
  const honorarios = await conCobros(filas.map(aFilaDeApi));
  return { honorarios, totales: sumarFilas(honorarios) };
}

/**
 * Los 12 meses de un año y la suma del año, con una sola consulta.
 * @param {number} anio - Año de 4 cifras.
 * @returns {Promise<{ meses: Array<{ periodo: string, honorarios: Object[], totales: Object }>, totales: Object }>}
 */
async function listarDelAnio(anio) {
  const filas = await query(`${SELECCION} WHERE h.periodo BETWEEN ? AND ? ORDER BY h.periodo, h.id`, [
    `${anio}-01-01`,
    `${anio}-12-01`,
  ]);
  const todas = await conCobros(filas.map(aFilaDeApi));
  const meses = Array.from({ length: 12 }, (_, i) => {
    const periodo = `${anio}-${String(i + 1).padStart(2, '0')}`;
    const honorarios = todas.filter((fila) => fila.periodo.startsWith(periodo));
    return { periodo, honorarios, totales: sumarFilas(honorarios) };
  });
  return { meses, totales: sumarFilas(todas) };
}

/** @returns {Promise<Object|null>} La fila con sus datos de encargado, cliente y caso, o null. */
async function obtener(id) {
  const [fila] = await query(`${SELECCION} WHERE h.id = ?`, [id]);
  return fila ? (await conCobros([aFilaDeApi(fila)]))[0] : null;
}

/**
 * El encargado puede ser un contador o un administrador (decisión del usuario, 2026-12-02: hay administradores
 * que también llevan trabajos).
 * @returns {Promise<boolean>} true si el id es de una cuenta con rol contador o administrador.
 */
async function puedeSerEncargado(usuarioId) {
  const [fila] = await query("SELECT 1 AS si FROM usuarios WHERE id = ? AND rol IN ('contador', 'administrador')", [
    usuarioId,
  ]);
  return Boolean(fila);
}

/** @returns {Promise<boolean>} true si el cliente existe en el catálogo y está activo. */
async function clienteActivoExiste(clienteId) {
  const [fila] = await query('SELECT 1 AS si FROM clientes WHERE id = ? AND activo = 1', [clienteId]);
  return Boolean(fila);
}

/** @returns {Promise<boolean>} true si el caso existe y es del cliente indicado. */
async function casoEsDelCliente(casoId, clienteId) {
  const [fila] = await query('SELECT 1 AS si FROM casos WHERE id = ? AND cliente_id = ?', [casoId, clienteId]);
  return Boolean(fila);
}

// Tope de seguridad, no de paginación: el selector del formulario necesita el catálogo activo completo
// (hoy ~210 clientes) y filtra en el navegador.
const LIMITE_CLIENTES_OPCIONES = 5000;
const LIMITE_CASOS_OPCIONES = 200;

/** Escapa `%`, `_` y `\` para usar un texto en un LIKE. */
const escaparComodines = (texto) => texto.replace(/[\\%_]/g, '\\$&');

/** @returns {Promise<Array<{id: number, nombre: string, rol: string}>>} Cuentas que pueden ser encargadas, por nombre. */
async function listarEncargados() {
  return query("SELECT id, nombre, rol FROM usuarios WHERE rol IN ('contador', 'administrador') ORDER BY nombre ASC, id ASC");
}

/**
 * @param {string} texto - Filtro por clave o razón social (puede ir vacío).
 * @returns {Promise<Array<{id: number, clave: string|null, nombre: string, rfc: string|null}>>} Clientes activos del catálogo.
 */
async function listarClientesActivos(texto) {
  const patron = `%${escaparComodines(texto)}%`;
  return query(
    `SELECT id, clave, nombre, rfc FROM clientes WHERE activo = 1 AND (nombre LIKE ? OR clave LIKE ?)
     ORDER BY nombre ASC, id ASC LIMIT ${LIMITE_CLIENTES_OPCIONES}`,
    [patron, patron],
  );
}

/** @returns {Promise<Array<{id: number, descripcion: string|null, estado: string}>>} Casos de un cliente, los más nuevos primero. */
async function listarCasosDelCliente(clienteId) {
  const filas = await query(
    `SELECT id, descripcion, estado FROM casos WHERE cliente_id = ? ORDER BY id DESC LIMIT ${LIMITE_CASOS_OPCIONES}`,
    [clienteId],
  );
  return filas.map((fila) => ({
    ...fila,
    descripcion:
      fila.descripcion && fila.descripcion.length > LONGITUD_DESCRIPCION_CASO
        ? `${fila.descripcion.slice(0, LONGITUD_DESCRIPCION_CASO - 1)}…`
        : (fila.descripcion ?? null),
  }));
}

/**
 * Inserta una fila ya validada.
 * @param {Object} valores - Columnas de `honorarios` (montos como texto con dos decimales).
 * @param {number} creadoPor - Cuenta que la da de alta.
 * @returns {Promise<number>} Id de la fila.
 */
async function crear(valores, creadoPor) {
  const resultado = await query(
    `INSERT INTO honorarios (periodo, encargado_id, cliente_id, caso_id, concepto, honorarios_total,
       cantidad_cobros, pct_encargado, pct_equipo, pct_alex, pct_otros, minutos_trabajo, fecha_inicio, fecha_fin, factura,
       comentarios, creado_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      valores.periodo,
      valores.encargado_id,
      valores.cliente_id,
      valores.caso_id,
      valores.concepto,
      valores.honorarios_total,
      valores.cantidad_cobros,
      valores.pct_encargado,
      valores.pct_equipo,
      valores.pct_alex,
      valores.pct_otros,
      valores.minutos_trabajo,
      valores.fecha_inicio,
      valores.fecha_fin,
      valores.factura ? 1 : 0,
      valores.comentarios,
      creadoPor,
    ],
  );
  return resultado.insertId;
}

const COLUMNAS_EDITABLES = [
  'periodo',
  'encargado_id',
  'cliente_id',
  'caso_id',
  'concepto',
  'honorarios_total',
  'cantidad_cobros',
  ...CAMPOS_DE_PORCENTAJE,
  'minutos_trabajo',
  'fecha_inicio',
  'fecha_fin',
  'factura',
  'comentarios',
];

/**
 * Coherencia entre lo ya cobrado y el esquema de cobros (total y N) que quedaría tras un cambio. Solo se revisa cuando
 * el cambio toca `honorarios_total` o `cantidad_cobros` y hay cobros registrados. Reglas: el total no baja de lo
 * cobrado (113); N no baja de los cobros registrados (114); y no puede quedar saldo sin un cobro donde registrarlo
 * (registrados = N con lo cobrado menor al total) ni cobros pendientes sin saldo (registrados < N con lo cobrado igual
 * al total). Los montos ya registrados nunca se reescriben.
 * @returns {null|{ rechazo: string, campo: string, registrados: number, cobrado: string, total: string }}
 */
function esquemaDeCobrosRechazado(cobros, actual, cambios) {
  const totalNuevo = 'honorarios_total' in cambios ? aCentavos(cambios.honorarios_total) : aCentavos(actual.honorarios_total);
  const cantidadNueva = 'cantidad_cobros' in cambios ? cambios.cantidad_cobros : actual.cantidad_cobros;
  const cambiaTotal = totalNuevo !== aCentavos(actual.honorarios_total);
  const cambiaCantidad = cantidadNueva !== actual.cantidad_cobros;
  if (!cambiaTotal && !cambiaCantidad) return null;
  const cobrado = cobros.reduce((suma, cobro) => suma + aCentavos(cobro.monto), 0);
  const registrados = cobros.length;
  const datos = { registrados, cobrado: centavosATexto(cobrado), total: centavosATexto(totalNuevo) };
  const campo = cambiaCantidad ? 'cantidad_cobros' : 'honorarios_total';
  if (cambiaTotal && totalNuevo < cobrado) return { rechazo: 'total_bajo', campo: 'honorarios_total', ...datos };
  if (registrados === 0) return null;
  if (cantidadNueva < registrados) return { rechazo: 'cantidad_baja', campo: 'cantidad_cobros', cantidad: cantidadNueva, ...datos };
  if (registrados >= cantidadNueva && cobrado < totalNuevo) return { rechazo: 'sin_cobros', campo, ...datos, falta: centavosATexto(totalNuevo - cobrado) };
  if (registrados < cantidadNueva && cobrado >= totalNuevo) return { rechazo: 'ya_cobrado', campo, ...datos };
  return null;
}

/**
 * Actualiza solo las columnas indicadas (las que no están en la lista de editables se ignoran). El honorario se bloquea
 * durante la transacción; si el cambio toca el total o la cantidad de cobros, se revisa contra los cobros registrados.
 * @param {number} id - Fila.
 * @param {Object} cambios - Columna → valor ya validado.
 * @returns {Promise<{ actualizado: true }|{ noExiste: true }|{ rechazo: string, campo: string }>}
 */
async function actualizar(id, cambios) {
  const columnas = COLUMNAS_EDITABLES.filter((columna) => columna in cambios);
  if (columnas.length === 0) return { actualizado: true };
  return conTransaccion(async (ejecutar) => {
    const [fila] = await ejecutar('SELECT honorarios_total, cantidad_cobros FROM honorarios WHERE id = ? FOR UPDATE', [id]);
    if (!fila) return { noExiste: true };
    if ('honorarios_total' in cambios || 'cantidad_cobros' in cambios) {
      const cobros = await ejecutar('SELECT monto FROM honorario_cobros WHERE honorario_id = ?', [id]);
      const rechazado = esquemaDeCobrosRechazado(cobros, fila, cambios);
      if (rechazado) return rechazado;
    }
    await ejecutar(`UPDATE honorarios SET ${columnas.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [
      ...columnas.map((c) => (c === 'factura' ? (cambios[c] ? 1 : 0) : cambios[c])),
      id,
    ]);
    return { actualizado: true };
  });
}

/**
 * Registra el siguiente cobro del honorario. Solo lleva fecha: el monto es la parte que toca (ver
 * `montoDeCobroEnCentavos`) con el honorario bloqueado, así dos cobros simultáneos se calculan uno después del otro.
 * @param {number} honorarioId
 * @param {string} fecha - AAAA-MM-DD, ya validada.
 * @param {number} usuarioId - quien lo registra.
 * @returns {Promise<{ noExiste: true }|{ sinCobrosDisponibles: number }|{ sinSaldo: true }|{ saldoMuyChico: number }|{ cobroId: number }>}
 */
async function agregarCobro(honorarioId, fecha, usuarioId) {
  return conTransaccion(async (ejecutar) => {
    const [honorario] = await ejecutar('SELECT honorarios_total, cantidad_cobros FROM honorarios WHERE id = ? FOR UPDATE', [honorarioId]);
    if (!honorario) return { noExiste: true };
    const cobros = await ejecutar('SELECT monto FROM honorario_cobros WHERE honorario_id = ?', [honorarioId]);
    if (cobros.length >= honorario.cantidad_cobros) return { sinCobrosDisponibles: honorario.cantidad_cobros };
    const saldo = aCentavos(honorario.honorarios_total) - cobros.reduce((suma, cobro) => suma + aCentavos(cobro.monto), 0);
    if (saldo <= 0) return { sinSaldo: true };
    const pendientes = honorario.cantidad_cobros - cobros.length;
    const monto = montoDeCobroEnCentavos(saldo, pendientes);
    if (monto <= 0) return { saldoMuyChico: pendientes };
    const resultado = await ejecutar('INSERT INTO honorario_cobros (honorario_id, fecha, monto, creado_por) VALUES (?, ?, ?, ?)', [
      honorarioId,
      fecha,
      centavosATexto(monto),
      usuarioId,
    ]);
    return { cobroId: resultado.insertId };
  });
}

/** Cambia solo la fecha de un cobro (el monto no se toca). @returns {Promise<{ noExiste: true }|{ cobroId: number }>} */
async function cambiarFechaDeCobro(honorarioId, cobroId, fecha) {
  return conTransaccion(async (ejecutar) => {
    const [honorario] = await ejecutar('SELECT id FROM honorarios WHERE id = ? FOR UPDATE', [honorarioId]);
    if (!honorario) return { noExiste: true };
    const [cobro] = await ejecutar('SELECT id FROM honorario_cobros WHERE id = ? AND honorario_id = ?', [cobroId, honorarioId]);
    if (!cobro) return { noExiste: true };
    await ejecutar('UPDATE honorario_cobros SET fecha = ? WHERE id = ?', [fecha, cobroId]);
    return { cobroId };
  });
}

/**
 * Quita un cobro, solo si es el último registrado (el de fecha más reciente y, a igual fecha, el de id mayor): así los
 * montos que quedan siguen siendo las partes que les tocaban.
 * @returns {Promise<{ noExiste: true }|{ noEsElUltimo: true }|{ quitado: true }>}
 */
async function quitarCobro(honorarioId, cobroId) {
  return conTransaccion(async (ejecutar) => {
    const [honorario] = await ejecutar('SELECT id FROM honorarios WHERE id = ? FOR UPDATE', [honorarioId]);
    if (!honorario) return { noExiste: true };
    const [existe] = await ejecutar('SELECT id FROM honorario_cobros WHERE id = ? AND honorario_id = ?', [cobroId, honorarioId]);
    if (!existe) return { noExiste: true };
    const [ultimo] = await ejecutar('SELECT id FROM honorario_cobros WHERE honorario_id = ? ORDER BY fecha DESC, id DESC LIMIT 1', [honorarioId]);
    if (ultimo.id !== cobroId) return { noEsElUltimo: true };
    await ejecutar('DELETE FROM honorario_cobros WHERE id = ?', [cobroId]);
    return { quitado: true };
  });
}

/** Borra la fila. @returns {Promise<void>} */
async function borrar(id) {
  await query('DELETE FROM honorarios WHERE id = ?', [id]);
}

module.exports = {
  CAMPOS_DE_MONTO,
  CAMPOS_DE_PORCENTAJE,
  COLUMNAS_EDITABLES,
  aCentavos,
  centavosATexto,
  listarDelMes,
  listarDelAnio,
  obtener,
  puedeSerEncargado,
  listarEncargados,
  listarClientesActivos,
  listarCasosDelCliente,
  clienteActivoExiste,
  casoEsDelCliente,
  crear,
  actualizar,
  montoDeCobroEnCentavos,
  agregarCobro,
  cambiarFechaDeCobro,
  quitarCobro,
  borrar,
};
