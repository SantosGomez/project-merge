const assert = require('node:assert');
const { describe, test, before, after, afterEach } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const { configurarSalida } = require('../src/utils/bitacoraSeguridad');
const { mesDeEntrega } = require('../src/config/obligaciones');
const { mesDeTrabajo, fechaLimiteDeCliente } = require('../src/utils/fechaLimiteCumplimiento');
const { consolidarClientes } = require('../src/utils/consolidarClientesRepetidos');
const { tipoDeRfc, entregaAnualDe, leerDatosAdicionales } = require('../src/utils/datosCliente');

/**
 * Rebanadas 170 (física o moral), 171 (mensual o anual) y 172 (contactos adicionales).
 * Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_`.
 */

const RFC_MORAL = 'ABC010101AB1';
const RFC_FISICA = 'GOMA800101AB2';
const PERIODO = mesDeTrabajo();
const MES = mesDeEntrega(PERIODO);
const OTRO_MES = (MES % 12) + 1;
const dos = (n) => String(n).padStart(2, '0');
/** AAAA-MM-DD del mes de entrega de PERIODO. */
const fechaDeEntrega = (dia) => {
  const [anio, mes] = PERIODO.split('-').map(Number);
  return `${mes === 12 ? anio + 1 : anio}-${dos(MES)}-${dos(dia)}`;
};

describe('reglas de los datos adicionales', () => {
  test('el RFC dice el tipo de persona, salvo los genéricos y los incompletos', () => {
    assert.strictEqual(tipoDeRfc(RFC_MORAL), 'moral');
    assert.strictEqual(tipoDeRfc(RFC_FISICA), 'fisica');
    for (const rfc of ['XAXX010101000', 'XEXX010101000', 'ABC', '', null]) assert.strictEqual(tipoDeRfc(rfc), null);
  });

  test('la entrega anual acepta solo días que existen; null es mensual', () => {
    assert.deepStrictEqual(leerDatosAdicionales({ entrega_anual: '03-31' }).datos, { anual_mes: 3, anual_dia: 31 });
    assert.deepStrictEqual(leerDatosAdicionales({ entrega_anual: '02-29' }).datos, { anual_mes: 2, anual_dia: 29 });
    assert.deepStrictEqual(leerDatosAdicionales({ entrega_anual: null }).datos, { anual_mes: null, anual_dia: null });
    for (const mala of ['04-31', '02-30', '13-01', '00-10', '03-00', '3-31', '', 331, true, {}]) {
      assert.ok(leerDatosAdicionales({ entrega_anual: mala }).error, JSON.stringify(mala));
    }
    assert.strictEqual(entregaAnualDe({ anual_mes: 3, anual_dia: 5 }), '03-05');
    assert.strictEqual(entregaAnualDe({ anual_mes: null, anual_dia: null }), null);
  });

  test('los contactos se limpian: el WhatsApp de diez dígitos lleva +52 y el nombre vacío queda en null', () => {
    const { datos } = leerDatosAdicionales({
      contactos: [
        { tipo: 'correo', valor: ' pagos@ejemplo.com ', nombre: ' Pagos ' },
        { tipo: 'whatsapp', valor: '55 1234-5678', nombre: '', recibe_avisos: false },
        { tipo: 'whatsapp', valor: '+1 (305) 555-0100' },
      ],
    });
    assert.deepStrictEqual(datos.contactos, [
      { tipo: 'correo', valor: 'pagos@ejemplo.com', nombre: 'Pagos', recibe_avisos: true },
      { tipo: 'whatsapp', valor: '+525512345678', nombre: null, recibe_avisos: false },
      { tipo: 'whatsapp', valor: '+13055550100', nombre: null, recibe_avisos: true },
    ]);
  });

  test('rechaza contactos mal escritos, repetidos o de más', () => {
    const correo = (valor) => ({ tipo: 'correo', valor });
    const malos = [
      'texto',
      [null],
      [{ tipo: 'fax', valor: '5512345678' }],
      [correo('sin-arroba')],
      [correo('a@ejemplo.com, b@ejemplo.com')],
      [correo(`${'a'.repeat(150)}@ejemplo.com`)],
      [{ tipo: 'whatsapp', valor: '1234' }],
      [{ tipo: 'whatsapp', valor: '55 1234 ABCD' }],
      [correo('a@ejemplo.com'), correo('A@Ejemplo.com')],
      [{ tipo: 'whatsapp', valor: '5512345678' }, { tipo: 'whatsapp', valor: '+52 55 1234 5678' }],
      [{ ...correo('a@ejemplo.com'), nombre: 'x'.repeat(81) }],
      [{ ...correo('a@ejemplo.com'), recibe_avisos: 'si' }],
      [1, 2, 3, 4, 5, 6].map((n) => correo(`a${n}@ejemplo.com`)),
    ];
    for (const contactos of malos) assert.ok(leerDatosAdicionales({ contactos }).error, JSON.stringify(contactos));
  });

  test('fecha límite de un cliente anual: exacta, sin días por RFC, y 29 de febrero con su último día', () => {
    const iva = { nombre: 'Pagos Definitivos de IVA', dia_limite: 17, mes_entrega: null };
    const anual = (anual_mes, anual_dia) => ({ rfc: RFC_MORAL, dictaminada: 0, anual_mes, anual_dia });
    // El 31 de marzo de 2029 es sábado: no se recorre.
    assert.strictEqual(fechaLimiteDeCliente('2029-02', iva, anual(3, 31)), '2029-03-31');
    assert.strictEqual(fechaLimiteDeCliente('2027-01', iva, anual(2, 29)), '2027-02-28');
    assert.strictEqual(fechaLimiteDeCliente('2028-01', iva, anual(2, 29)), '2028-02-29');
    assert.strictEqual(fechaLimiteDeCliente('2026-12', iva, anual(1, 15)), '2027-01-15');
    assert.strictEqual(fechaLimiteDeCliente('2027-02', { nombre: 'ISN', dia_limite: null, mes_entrega: null }, anual(3, 31)), '2027-03-31');
    // «Avisos de transporte» conserva su propio mes y su día.
    const avisos = { nombre: 'Avisos de transporte', dia_limite: 17, mes_entrega: 3 };
    assert.strictEqual(fechaLimiteDeCliente('2027-02', avisos, anual(3, 31)), '2027-03-17');
  });
});

describe('datos adicionales en la API', () => {
  let servidor;
  const cuentas = {};
  const tokens = {};
  let secuencia = 0;
  const nombre = () => `zz_test_cliente_adicional_${(secuencia += 1)}_${Date.now()}`;
  const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
  const crear = async (datos = {}) => {
    const r = await pedir('administrador', 'POST', '/ajustes/clientes', { nombre: nombre(), clave: `ZT${(secuencia += 1)}`, ...datos });
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    return r.body.cliente;
  };
  const editar = (id, cambios) => pedir('administrador', 'PATCH', `/ajustes/clientes/${id}`, cambios);
  const obligacion = async (texto) => (await query('SELECT id FROM cumplimiento_obligaciones WHERE nombre = ?', [texto]))[0].id;
  const asignar = async (id, ...textos) => {
    for (const texto of textos) await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [id, await obligacion(texto)]);
  };
  const enTablero = async (cliente, periodo = PERIODO) => {
    const r = await pedir('administrador', 'GET', `/cumplimientos?periodo=${periodo}&q=${encodeURIComponent(cliente.nombre)}`);
    return r.body.clientes.find((c) => c.id === cliente.id);
  };

  before(async () => {
    await prepararBaseDeDatos();
    const [base] = await query('SELECT DATABASE() AS base');
    assert.strictEqual(base.base, 'delgrow_merge', 'las pruebas solo corren contra delgrow_merge');
    servidor = await iniciarServidor();
    for (const rol of ['administrador', 'contador']) {
      cuentas[rol] = await crearUsuarioDePrueba(rol);
      tokens[rol] = await iniciarSesion(servidor.puerto, cuentas[rol].correo, cuentas[rol].password);
    }
    await query("INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'cartera_clientes', 'edicion')", [
      cuentas.contador.id,
    ]);
  });
  afterEach(() => query("DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_adicional%'"));
  after(async () => {
    await limpiarDatosDePrueba();
    await servidor.cerrar();
    await cerrarBaseDeDatos();
  });

  test('tipo de persona: lo decide el RFC, se guarda sin RFC y choca si no coincide', async () => {
    assert.strictEqual((await crear({ rfc: RFC_MORAL })).tipo_persona, 'moral');
    const fisica = await crear({ tipo_persona: 'fisica' });
    assert.strictEqual(fisica.tipo_persona, 'fisica');
    assert.strictEqual((await crear()).tipo_persona, null);

    const choque = await pedir('administrador', 'POST', '/ajustes/clientes', { nombre: nombre(), rfc: RFC_MORAL, tipo_persona: 'fisica' });
    assert.strictEqual(choque.statusCode, 400);
    assert.match(choque.body.mensaje, /no coincide con el RFC sobre tipo de persona: /);
    assert.strictEqual((await editar(fisica.id, { tipo_persona: 'otra' })).statusCode, 400);

    // Al capturar después el RFC, el tipo se pone al día; al quitarlo, se conserva.
    assert.strictEqual((await editar(fisica.id, { rfc: RFC_MORAL })).body.cliente.tipo_persona, 'moral');
    assert.strictEqual((await editar(fisica.id, { tipo_persona: 'fisica' })).statusCode, 400);
    assert.strictEqual((await editar(fisica.id, { rfc: null })).body.cliente.tipo_persona, 'moral');
    assert.strictEqual((await editar(fisica.id, { tipo_persona: null })).body.cliente.tipo_persona, null);
  });

  test('responsable del contacto: una empresa con correo o teléfono lo necesita; una persona física, no', async () => {
    const alta = (datos) => pedir('administrador', 'POST', '/ajustes/clientes', { nombre: nombre(), ...datos });
    for (const datos of [{ rfc: RFC_MORAL, email: 'zz_test_e@ejemplo.com' }, { tipo_persona: 'moral', telefono: '5511112222', responsable: '  ' }]) {
      const falta = await alta(datos);
      assert.strictEqual(falta.statusCode, 400);
      assert.match(falta.body.mensaje, / sobre responsable del contacto: /);
    }
    assert.strictEqual((await alta({ tipo_persona: 'moral', responsable: 'x'.repeat(81) })).statusCode, 400);
    assert.strictEqual((await alta({ tipo_persona: 'moral', responsable: 5 })).statusCode, 400);
    assert.strictEqual((await crear({ tipo_persona: 'moral' })).responsable, null);
    assert.strictEqual((await crear({ tipo_persona: 'fisica', telefono: '5511112222', responsable: 'Ana' })).responsable, null);
    assert.strictEqual((await crear({ telefono: '5511112222' })).responsable, null);

    const empresa = await crear({ rfc: RFC_MORAL, telefono: '5511112222', responsable: ' Ana Prueba ' });
    assert.strictEqual(empresa.responsable, 'Ana Prueba');
    const enLista = (await pedir('administrador', 'GET', '/ajustes/clientes')).body.clientes.find((c) => c.id === empresa.id);
    assert.strictEqual(enLista.responsable, 'Ana Prueba');
    assert.strictEqual((await editar(empresa.id, { responsable: null })).statusCode, 400);
    assert.strictEqual((await editar(empresa.id, { responsable: null, telefono: null })).body.cliente.responsable, null);
    assert.strictEqual((await editar(empresa.id, { email: 'zz_test_e@ejemplo.com' })).statusCode, 400);
    assert.strictEqual((await editar(empresa.id, { email: 'zz_test_e@ejemplo.com', responsable: 'Luis' })).body.cliente.responsable, 'Luis');
    // Al pasar a persona física ya no aplica.
    assert.strictEqual((await editar(empresa.id, { rfc: RFC_FISICA })).body.cliente.responsable, null);
  });

  test('una empresa anterior sin responsable se puede desactivar o cambiar en otros datos', async () => {
    const empresa = await crear({ rfc: RFC_MORAL });
    await query('UPDATE clientes SET telefono = ? WHERE id = ?', ['5511112222', empresa.id]);
    assert.strictEqual((await editar(empresa.id, { activo: false })).statusCode, 200);
    assert.strictEqual((await editar(empresa.id, { dictaminada: true })).statusCode, 200);
    assert.strictEqual((await editar(empresa.id, { telefono: '5511113333' })).statusCode, 400);
  });

  test('un contador guarda y ve el responsable en su cartera, y al fusionar repetidos se conserva', async () => {
    const datos = { nombre: nombre(), tipo_persona: 'moral', telefono: '5511112222' };
    assert.strictEqual((await pedir('contador', 'POST', '/clientes/propio', datos)).statusCode, 400);
    const alta = await pedir('contador', 'POST', '/clientes/propio', { ...datos, responsable: 'Ana' });
    assert.strictEqual(alta.statusCode, 201, JSON.stringify(alta.body));
    const { id } = alta.body.cliente;
    assert.strictEqual((await pedir('contador', 'PATCH', `/clientes/propio/${id}`, { responsable: '' })).statusCode, 400);
    const lista = await pedir('contador', 'GET', '/clientes/mi-cartera?detalle=1');
    assert.strictEqual(lista.body.clientes.find((c) => c.id === id).responsable, 'Ana');

    const canonico = nombre();
    const conservar = await crear({ nombre: canonico, tipo_persona: 'moral' });
    const repetido = await crear({ nombre: `${canonico}.`, tipo_persona: 'moral', telefono: '5511112222', responsable: 'Luis' });
    await consolidarClientes({ canonicos: [canonico], aplicar: true, aprobar: async () => true, limitarA: [conservar.id, repetido.id] });
    const [final] = await query('SELECT telefono, responsable FROM clientes WHERE id = ?', [conservar.id]);
    assert.deepStrictEqual([final.telefono, final.responsable], ['5511112222', 'Luis']);
  });

  test('un contador guarda los tres datos desde su cartera y los ve en su lista', async () => {
    const contactos = [{ tipo: 'correo', valor: 'zz_test_pagos@ejemplo.com', nombre: 'Pagos', recibe_avisos: true }];
    const alta = await pedir('contador', 'POST', '/clientes/propio', { nombre: nombre(), tipo_persona: 'moral', entrega_anual: '03-31', contactos });
    assert.strictEqual(alta.statusCode, 201, JSON.stringify(alta.body));
    const { id } = alta.body.cliente;
    const lista = await pedir('contador', 'GET', '/clientes/mi-cartera?detalle=1');
    const propio = lista.body.clientes.find((c) => c.id === id);
    assert.deepStrictEqual([propio.tipo_persona, propio.entrega_anual, propio.contactos], ['moral', '03-31', contactos]);
    const cambio = await pedir('contador', 'PATCH', `/clientes/propio/${id}`, { entrega_anual: null, contactos: [] });
    assert.deepStrictEqual([cambio.body.cliente.entrega_anual, cambio.body.cliente.contactos], [null, []]);
    assert.strictEqual((await pedir('contador', 'PATCH', `/clientes/propio/${id}`, { entrega_anual: '02-31' })).statusCode, 400);
  });

  test('los contactos se reemplazan completos, un error no cambia nada y la bitácora no lleva sus datos', async () => {
    const correo = { tipo: 'correo', valor: 'zz_test_uno@ejemplo.com', nombre: null, recibe_avisos: true };
    const whatsapp = { tipo: 'whatsapp', valor: '+525512345678', nombre: 'Dueño', recibe_avisos: false };
    const cliente = await crear({ contactos: [correo] });
    assert.deepStrictEqual(cliente.contactos, [correo]);
    const lineas = [];
    const restaurar = configurarSalida((linea) => lineas.push(linea));
    try {
      assert.deepStrictEqual((await editar(cliente.id, { contactos: [whatsapp, correo] })).body.cliente.contactos, [whatsapp, correo]);
    } finally {
      restaurar();
    }
    assert.ok(lineas.some((l) => l.includes('"campos":"contactos"')));
    assert.ok(!lineas.some((l) => l.includes('zz_test_uno') || l.includes('5512345678')));
    assert.strictEqual((await editar(cliente.id, { nombre: nombre(), contactos: [correo, correo] })).statusCode, 400);
    const guardado = (await pedir('administrador', 'GET', '/ajustes/clientes')).body.clientes.find((c) => c.id === cliente.id);
    assert.deepStrictEqual([guardado.nombre, guardado.contactos], [cliente.nombre, [whatsapp, correo]]);
    // Un cambio de otro dato no toca los contactos.
    assert.strictEqual((await editar(cliente.id, { telefono: '5511112222' })).body.cliente.contactos.length, 2);
  });

  test('un cliente anual solo tiene obligaciones en su mes de entrega, con su fecha exacta', async () => {
    const enSuMes = await crear({ rfc: RFC_MORAL, entrega_anual: `${dos(MES)}-15` });
    const enOtro = await crear({ entrega_anual: `${dos(OTRO_MES)}-15` });
    for (const { id } of [enSuMes, enOtro]) await asignar(id, 'Pagos Definitivos de IVA', 'ISN (impuesto sobre nómina)');

    const conCeldas = await enTablero(enSuMes);
    assert.strictEqual(conCeldas.entrega_anual, `${dos(MES)}-15`);
    assert.deepStrictEqual(conCeldas.obligaciones.map((o) => o.fecha_limite), [fechaDeEntrega(15), fechaDeEntrega(15)]);
    const sinCeldas = await enTablero(enOtro);
    assert.deepStrictEqual([sinCeldas.entrega_anual, sinCeldas.obligaciones], [`${dos(OTRO_MES)}-15`, []]);
    assert.deepStrictEqual(await query('SELECT id FROM cumplimientos WHERE cliente_id = ?', [enOtro.id]), []);

    // Fuera de su mes tampoco se captura, ni en lote.
    const iva = await obligacion('Pagos Definitivos de IVA');
    const cuerpo = { periodo: PERIODO, obligacion_id: iva, estado: 'presentado', cliente_ids: [enSuMes.id, enOtro.id] };
    const masivo = await pedir('administrador', 'POST', '/cumplimientos/masivo', cuerpo);
    assert.strictEqual(masivo.body.actualizados, 1, JSON.stringify(masivo.body));
    assert.deepStrictEqual(masivo.body.omitidos, [{ cliente_id: enOtro.id, motivo: 'sin_obligacion' }]);
  });

  test('al cambiar entre mensual y anual se corrige lo pendiente y no se borra nada', async () => {
    const cliente = await crear();
    await asignar(cliente.id, 'Pagos Definitivos de IVA', 'DIOT');
    const mensual = (await enTablero(cliente)).obligaciones.map((o) => o.fecha_limite);
    const diot = await obligacion('DIOT');
    const capturada = await pedir('administrador', 'PUT', `/cumplimientos/clientes/${cliente.id}/obligaciones/${diot}/${PERIODO}`, { estado: 'en_proceso' });
    assert.strictEqual(capturada.statusCode, 200);
    const guardadaAntes = await query('SELECT fecha_limite FROM cumplimientos WHERE cliente_id = ? AND obligacion_id = ?', [cliente.id, diot]);

    assert.strictEqual((await editar(cliente.id, { entrega_anual: `${dos(MES)}-20` })).statusCode, 200);
    const anual = (await enTablero(cliente)).obligaciones;
    assert.strictEqual(anual.find((o) => o.obligacion_id !== diot).fecha_limite, fechaDeEntrega(20));
    assert.deepStrictEqual(
      await query('SELECT fecha_limite FROM cumplimientos WHERE cliente_id = ? AND obligacion_id = ?', [cliente.id, diot]),
      guardadaAntes,
      'lo que alguien capturó no se mueve'
    );
    // Cambiar solo el día también corrige; en otro mes se ocultan pero siguen guardadas.
    await editar(cliente.id, { entrega_anual: `${dos(MES)}-21` });
    assert.strictEqual((await enTablero(cliente)).obligaciones.find((o) => o.obligacion_id !== diot).fecha_limite, fechaDeEntrega(21));
    await editar(cliente.id, { entrega_anual: `${dos(OTRO_MES)}-01` });
    assert.deepStrictEqual((await enTablero(cliente)).obligaciones, []);
    assert.strictEqual((await query('SELECT id FROM cumplimientos WHERE cliente_id = ?', [cliente.id])).length, 2);
    await editar(cliente.id, { entrega_anual: null });
    const deVuelta = (await enTablero(cliente)).obligaciones;
    assert.strictEqual(deVuelta.length, 2);
    assert.strictEqual(deVuelta.find((o) => o.obligacion_id !== diot).fecha_limite, mensual[0]);
  });

  test('«Avisos de transporte» conserva marzo aunque el cliente anual entregue en otro mes', async () => {
    const cliente = await crear({ entrega_anual: '06-30' });
    await asignar(cliente.id, 'Pagos Definitivos de IVA', 'Avisos de transporte');
    const nombres = async (periodo) => (await enTablero(cliente, periodo)).obligaciones.map((o) => o.nombre);
    assert.deepStrictEqual(await nombres('2026-02'), ['Avisos de transporte']);
    assert.deepStrictEqual(await nombres('2026-05'), ['Pagos Definitivos de IVA']);
    assert.deepStrictEqual(await nombres('2026-06'), []);
  });

  test('al fusionar repetidos se juntan los contactos y el conservado hereda la entrega anual si no tenía', async () => {
    const correo = (valor) => ({ tipo: 'correo', valor, nombre: null, recibe_avisos: true });
    const canonico = nombre();
    const conservar = await crear({ nombre: canonico, tipo_persona: 'fisica', contactos: [correo('zz_test_a@ejemplo.com')] });
    const repetido = await crear({
      nombre: `${canonico}.`,
      rfc: RFC_MORAL,
      entrega_anual: '03-31',
      contactos: [correo('zz_test_a@ejemplo.com'), correo('zz_test_b@ejemplo.com')],
    });
    await consolidarClientes({ canonicos: [canonico], aplicar: true, aprobar: async () => true, limitarA: [conservar.id, repetido.id] });
    const final = (await pedir('administrador', 'GET', '/ajustes/clientes')).body.clientes.find((c) => c.id === conservar.id);
    assert.deepStrictEqual(final.contactos.map((c) => c.valor), ['zz_test_a@ejemplo.com', 'zz_test_b@ejemplo.com']);
    assert.deepStrictEqual([final.rfc, final.tipo_persona, final.entrega_anual], [RFC_MORAL, 'moral', '03-31']);
    assert.deepStrictEqual(await query('SELECT id FROM clientes WHERE id = ?', [repetido.id]), []);
  });

  test('al fusionar gana la entrega anual del conservado y su tipo no se borra', async () => {
    const canonico = nombre();
    const conservar = await crear({ nombre: canonico, tipo_persona: 'moral', entrega_anual: '06-15' });
    // Un RFC genérico no dice el tipo.
    const repetido = await crear({ nombre: `${canonico}.`, rfc: 'XAXX010101000', entrega_anual: '03-31' });
    await consolidarClientes({ canonicos: [canonico], aplicar: true, aprobar: async () => true, limitarA: [conservar.id, repetido.id] });
    const final = (await pedir('administrador', 'GET', '/ajustes/clientes')).body.clientes.find((c) => c.id === conservar.id);
    assert.deepStrictEqual([final.tipo_persona, final.entrega_anual], ['moral', '06-15']);
  });
});
