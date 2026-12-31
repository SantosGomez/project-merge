const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearClienteDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { query } = require('../src/config/db');
const { configurarSalida } = require('../src/utils/bitacoraSeguridad');
const { fechaLimiteDeCliente, mesDeTrabajo } = require('../src/utils/fechaLimiteCumplimiento');
const {
  NOMBRES_CANONICOS,
  planificarConsolidacion,
  consolidarClientes,
} = require('../src/utils/consolidarClientesRepetidos');

const SUFIJO = Date.now().toString(36);
const canonico = `ZZ TEST ACME ${SUFIJO} SA DE CV`;
const variante = `zz test acme ${SUFIJO}, S.A. de C.V.`;
const canonicoDup = `ZZ TEST ACME DUP ${SUFIJO} SA DE CV`;
const varianteDup = `zz test acme dup ${SUFIJO}, S.A. de C.V.`;
const otro = `ZZ TEST OTRO ${SUFIJO} SA DE CV`;
const folio = `ZZ56E-${SUFIJO}`;
const canonicoRenombre = `ZZ TEST RENOMBRE ${SUFIJO} SA DE CV`;
const varianteConservada = `zz test renombre ${SUFIJO}, S.A. de C.V.`;
const varianteMinusculas = `zz test renombre ${SUFIJO} sa de cv`;
const canonicoSinAprobar = `ZZ TEST SIN APROBAR ${SUFIJO} SA DE CV`;
const otroSinAprobar = `ZZ TEST OTRO SIN APROBAR ${SUFIJO} SA DE CV`;
const folioRenombre = `ZZ56E-R-${SUFIJO}`;
const CLAVE_HEREDADA = 'Z' + Math.random().toString(36).slice(2, 5);
const canonicoHereda = `ZZ TEST HEREDA ${SUFIJO} SA DE CV`;
const varianteHereda = `zz test hereda ${SUFIJO}, S.A. de C.V.`;
const canonicoChoque = `ZZ TEST CHOQUE ${SUFIJO} SA DE CV`;
const varianteChoque = `zz test choque ${SUFIJO}, S.A. de C.V.`;
const otroFaltante = `ZZ TEST AJENO FALTANTE ${SUFIJO} SA DE CV`;
const inexistente = `ZZ TEST NO EXISTE ${SUFIJO} SA DE CV`;
const canonicoMapa = `ZZ TEST MAPA ${SUFIJO} SA DE CV`;
const varianteMapa = `zz test mapa ${SUFIJO}, S.A. de C.V.`;
const canonicoObsoleto = `ZZ TEST OBSOLETO ${SUFIJO} SA DE CV`;
const varianteObsoleto = `zz test obsoleto ${SUFIJO}, S.A. de C.V.`;
const varianteObsoletoRenombrada = `ZZ TEST OBSOLETO RENOMBRADA ${SUFIJO} SA DE CV`;
const canonicoClaves = `ZZ TEST CLAVES ${SUFIJO} SA DE CV`;
const varianteClaves = `zz test claves ${SUFIJO}, S.A. de C.V.`;
const ID_ORIGEN_MAPA = 2000000000 + Math.floor(Math.random() * 100000);
const claveUno = 'Y' + Math.random().toString(36).slice(2, 5);
const claveDos = 'X' + Math.random().toString(36).slice(2, 5);
const canonicoUsuario = `ZZ TEST USUARIO ${SUFIJO} SA DE CV`;
const varianteUsuario = `zz test usuario ${SUFIJO}, S.A. de C.V.`;
const canonicoHonorarios = `ZZ TEST HONORARIOS ${SUFIJO} SA DE CV`;
const varianteHonorarios = `zz test honorarios ${SUFIJO}, S.A. de C.V.`;

describe('rebanada 56e: consolidar clientes repetidos', () => {
  let conservarId;
  let ajenoId;

  before(prepararBaseDeDatos);

  after(async () => {
    const nombres = [
      canonico,
      variante,
      canonicoDup,
      varianteDup,
      otro,
      canonicoRenombre,
      varianteConservada,
      varianteMinusculas,
      canonicoSinAprobar,
      otroSinAprobar,
      canonicoHereda,
      varianteHereda,
      canonicoUsuario,
      varianteUsuario,
      canonicoChoque,
      varianteChoque,
      otroFaltante,
      canonicoMapa,
      varianteMapa,
      canonicoObsoleto,
      varianteObsoleto,
      varianteObsoletoRenombrada,
      canonicoClaves,
      varianteClaves,
      canonicoHonorarios,
      varianteHonorarios,
    ];
    const marcas = nombres.map(() => '?').join(', ');
    await query(`DELETE FROM honorarios WHERE cliente_id IN (SELECT id FROM clientes WHERE nombre IN (${marcas}))`, nombres);
    await query('DELETE FROM documentos WHERE folio IN (?, ?)', [folio, folioRenombre]);
    await query(`DELETE FROM auditorias WHERE Cliente IN (${marcas})`, nombres);
    await query(`DELETE FROM casos WHERE cliente IN (${marcas})`, nombres);
    await query('DELETE FROM unificacion_mapa WHERE id_origen = ?', [ID_ORIGEN_MAPA]);
    await query(`DELETE FROM cartera_actividad WHERE cliente_id IN (SELECT id FROM clientes WHERE nombre IN (${marcas}))`, nombres);
    await query(`DELETE FROM cliente_contador WHERE cliente_id IN (SELECT id FROM clientes WHERE nombre IN (${marcas}))`, nombres);
    await query("DELETE FROM tipos_actividad WHERE nombre LIKE 'ZZ TEST TIPO%'");
    await query(`DELETE FROM clientes WHERE nombre IN (${marcas})`, nombres);
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test('los tres nombres de la carpeta de papelería son la lista canónica', () => {
    assert.deepStrictEqual(NOMBRES_CANONICOS, [
      'ACME TRANSLOGISTICS SA DE CV',
      'BURGOS PLUS GASOLINERAS SA DE CV',
      'STAY FIT SA DE CV',
    ]);
  });

  test('el plan elige el nombre exacto y separa las variantes de los clientes ajenos', () => {
    const ahora = new Date();
    const plan = planificarConsolidacion(
      [
        { id: 1, nombre: canonico, activo: 1, creado_en: ahora, clave: null, con_documentos: 0 },
        { id: 2, nombre: variante, activo: 1, creado_en: ahora, clave: 'A1', con_documentos: 0 },
        { id: 3, nombre: otro, activo: 1, creado_en: ahora, clave: null, con_documentos: 0 },
      ],
      [canonico]
    );
    assert.strictEqual(plan.grupos.length, 1);
    assert.strictEqual(plan.grupos[0].canonico, canonico);
    assert.strictEqual(plan.grupos[0].conservar.id, 1, 'gana el que ya tiene el nombre exacto');
    assert.deepStrictEqual(plan.grupos[0].fusionar.map((f) => f.id), [2]);
    assert.deepStrictEqual(plan.desactivar.map((f) => f.id), [3]);
  });

  test('sin el nombre exacto gana el que tiene documentos, luego el que tiene clave', () => {
    const ahora = new Date();
    const clientes = [
      { id: 1, nombre: variante, activo: 1, creado_en: ahora, clave: 'A1', con_documentos: 0 },
      { id: 2, nombre: `ZZ TEST ACME ${SUFIJO} SA DE CV`, activo: 1, creado_en: ahora, clave: null, con_documentos: 1 },
    ];
    const plan = planificarConsolidacion(clientes, [canonico]);
    assert.strictEqual(plan.grupos[0].conservar.id, 2, 'los documentos pesan más que la clave');
  });

  test('la vista previa no escribe nada', async () => {
    const id = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonico])).insertId;
    const idVariante = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [variante])).insertId;
    try {
      const plan = await consolidarClientes({ canonicos: [canonico], aplicar: false, limitarA: [id, idVariante] });
      assert.strictEqual(plan.grupos.length, 1);
      const filas = await query('SELECT id FROM clientes WHERE id IN (?, ?)', [id, idVariante]);
      assert.strictEqual(filas.length, 2, 'sigue sin tocarse');
    } finally {
      await query('DELETE FROM clientes WHERE id IN (?, ?)', [id, idVariante]);
    }
  });

  test('aplicar fusiona variantes, mueve referencias y desactiva los clientes ajenos', async () => {
    const contador = await crearUsuarioDePrueba('contador');
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonico])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [variante])).insertId;
    const ajeno = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [otro])).insertId;
    conservarId = conservar;
    ajenoId = ajeno;

    await query('INSERT INTO cliente_contador (cliente_id, usuario_id, asignado_en) VALUES (?, ?, NOW(3))', [fusionar, contador.id]);
    await query(
      `INSERT INTO documentos (folio, cliente_id, empresa_id, tipo_doc_id, departamento_id, usuario_recep_id, via_entrega, periodo, asunto)
       VALUES (?, ?, (SELECT id FROM empresas LIMIT 1), (SELECT id FROM tipos_documento LIMIT 1),
               (SELECT id FROM departamentos LIMIT 1), ?, 'CORREO', '2026-11', 'Prueba 56e')`,
      [folio, fusionar, contador.id]
    );
    await query('INSERT INTO casos (contador_id, cliente, estado, prioridad) VALUES (?, ?, ?, ?)', [
      contador.id,
      variante,
      'Pendiente',
      'Media',
    ]);

    const plan = await consolidarClientes({
      canonicos: [canonico],
      aplicar: true,
      aprobar: async () => true,
      aprobarDesactivar: async () => true,
      limitarA: [conservar, fusionar, ajeno],
    });
    assert.strictEqual(plan.grupos.length, 1);
    assert.deepStrictEqual(plan.desactivar.map((f) => f.id), [ajeno]);

    const clientes = await query('SELECT id, nombre, activo FROM clientes WHERE id IN (?, ?, ?) ORDER BY id', [
      conservar,
      fusionar,
      ajeno,
    ]);
    assert.strictEqual(clientes.length, 2, 'la variante se borró al fusionarla');
    const [conservado] = clientes.filter((f) => f.id === conservar);
    assert.strictEqual(conservado.nombre, canonico);
    assert.strictEqual(Number(conservado.activo), 1);
    const [desactivado] = clientes.filter((f) => f.id === ajeno);
    assert.strictEqual(Number(desactivado.activo), 0);

    const vinculos = await query('SELECT usuario_id FROM cliente_contador WHERE cliente_id = ?', [conservar]);
    assert.deepStrictEqual(vinculos.map((f) => f.usuario_id), [contador.id], 'el contador se movió al cliente conservado');
    const documentos = await query('SELECT cliente_id FROM documentos WHERE folio = ?', [folio]);
    assert.strictEqual(Number(documentos[0].cliente_id), conservar, 'el documento se movió');
    const casos = await query('SELECT cliente FROM casos WHERE contador_id = ? AND cliente = ?', [contador.id, canonico]);
    assert.strictEqual(casos.length, 1, 'el texto del caso se cambió al nombre canónico');
  });

  test('al chocar dos actividades del mismo tipo y mes gana la que ya estaba hecha', async () => {
    const contador = await crearUsuarioDePrueba('contador');
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonicoDup])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [varianteDup])).insertId;
    const tipo = (await query('INSERT INTO tipos_actividad (usuario_id, nombre, creado_en) VALUES (?, ?, NOW())', [
      contador.id,
      `ZZ TEST TIPO 56E ${SUFIJO}`,
    ])).insertId;

    await query(
      `INSERT INTO actividades_mes (usuario_id, cliente_id, tipo_id, mes, estado)
       VALUES (?, ?, ?, '2026-11', 'pendiente'), (?, ?, ?, '2026-11', 'hecha')`,
      [contador.id, conservar, tipo, contador.id, fusionar, tipo]
    );

    await consolidarClientes({
      canonicos: [canonicoDup],
      aplicar: true,
      aprobar: async () => true,
      limitarA: [conservar, fusionar],
    });

    const actividades = await query('SELECT cliente_id, estado FROM actividades_mes WHERE tipo_id = ? AND mes = ?', [
      tipo,
      '2026-11',
    ]);
    assert.strictEqual(actividades.length, 1, 'el duplicado se colapsa en una sola fila');
    assert.strictEqual(Number(actividades[0].cliente_id), conservar);
    assert.strictEqual(actividades[0].estado, 'hecha', 'no se pierde que la actividad ya estaba hecha');
  });

  test('al renombrar al conservado, sus casos y auditorías siguen ligados y el rename no choca con una variante en minúsculas', async () => {
    const contador = await crearUsuarioDePrueba('contador');
    // El conservado tiene documentos pero otro nombre; la variante en minúsculas chocaría con el
    // índice único (colación sin mayúsculas) si el rename se hiciera antes de borrarla.
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [varianteConservada])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [varianteMinusculas])).insertId;
    await query(
      `INSERT INTO documentos (folio, cliente_id, empresa_id, tipo_doc_id, departamento_id, usuario_recep_id, via_entrega, periodo, asunto)
       VALUES (?, ?, (SELECT id FROM empresas LIMIT 1), (SELECT id FROM tipos_documento LIMIT 1),
               (SELECT id FROM departamentos LIMIT 1), ?, 'CORREO', '2026-11', 'Prueba 56e renombre')`,
      [folioRenombre, conservar, contador.id]
    );
    await query('INSERT INTO casos (contador_id, cliente, estado, prioridad) VALUES (?, ?, ?, ?)', [
      contador.id,
      varianteConservada,
      'Pendiente',
      'Media',
    ]);

    const plan = await consolidarClientes({
      canonicos: [canonicoRenombre],
      aplicar: true,
      aprobar: async () => true,
      limitarA: [conservar, fusionar],
    });
    assert.strictEqual(plan.grupos.length, 1);
    assert.strictEqual(plan.grupos[0].conservar.id, conservar);

    const [cliente] = await query('SELECT nombre FROM clientes WHERE id = ?', [conservar]);
    assert.strictEqual(cliente.nombre, canonicoRenombre);
    const casos = await query('SELECT cliente FROM casos WHERE contador_id = ?', [contador.id]);
    assert.deepStrictEqual(
      casos.map((fila) => fila.cliente),
      [canonicoRenombre],
      'el caso del conservado sigue coincidiendo con el nombre del cliente'
    );
  });

  test('al fusionar, los honorarios de la variante pasan al cliente conservado (rebanada 66b)', async () => {
    const contador = await crearUsuarioDePrueba('contador');
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonicoHonorarios])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [varianteHonorarios])).insertId;
    const honorario = (
      await query(
        `INSERT INTO honorarios (periodo, encargado_id, cliente_id, concepto, honorarios_total, creado_por)
         VALUES ('2026-06-01', ?, ?, 'zz_test_ consolidar', 1000, ?)`,
        [contador.id, fusionar, contador.id]
      )
    ).insertId;

    await consolidarClientes({
      canonicos: [canonicoHonorarios],
      aplicar: true,
      aprobar: async () => true,
      limitarA: [conservar, fusionar],
    });

    const [fila] = await query('SELECT cliente_id FROM honorarios WHERE id = ?', [honorario]);
    assert.strictEqual(Number(fila.cliente_id), conservar, 'el honorario se movió al conservado');
    const variantes = await query('SELECT id FROM clientes WHERE id = ?', [fusionar]);
    assert.strictEqual(variantes.length, 0, 'la variante se borró');
  });

  test('al fusionar, el conservado hereda la clave, el correo y el teléfono que no tenía', async () => {
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonicoHereda])).insertId;
    const fusionar = (
      await query(
        'INSERT INTO clientes (usuario_id, clave, email, telefono, nombre, activo, creado_en) VALUES (NULL, ?, ?, ?, ?, 1, NOW())',
        [CLAVE_HEREDADA, 'zz56e@ejemplo.com', '5551234567', varianteHereda]
      )
    ).insertId;

    await consolidarClientes({
      canonicos: [canonicoHereda],
      aplicar: true,
      aprobar: async () => true,
      limitarA: [conservar, fusionar],
    });

    const [fila] = await query('SELECT clave, email, telefono FROM clientes WHERE id = ?', [conservar]);
    assert.strictEqual(fila.clave, CLAVE_HEREDADA);
    assert.strictEqual(fila.email, 'zz56e@ejemplo.com');
    assert.strictEqual(fila.telefono, '5551234567');
  });

  test('un conservado sin contador en cliente_contador no pierde su usuario_id', async () => {
    const contador = await crearUsuarioDePrueba('contador');
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (?, ?, 1, NOW())', [contador.id, canonicoUsuario])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [varianteUsuario])).insertId;

    await consolidarClientes({
      canonicos: [canonicoUsuario],
      aplicar: true,
      aprobar: async () => true,
      limitarA: [conservar, fusionar],
    });

    const [fila] = await query('SELECT usuario_id FROM clientes WHERE id = ?', [conservar]);
    assert.strictEqual(Number(fila.usuario_id), contador.id);
  });

  test('desactivar a los clientes ajenos exige su propia aprobación', async () => {
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonicoSinAprobar])).insertId;
    const ajeno = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [otroSinAprobar])).insertId;

    const plan = await consolidarClientes({
      canonicos: [canonicoSinAprobar],
      aplicar: true,
      aprobar: async () => true,
      aprobarDesactivar: async () => false,
      limitarA: [conservar, ajeno],
    });
    assert.strictEqual(plan.desactivar.length, 0, 'lo no aprobado no se reporta como hecho');
    const [fila] = await query('SELECT activo FROM clientes WHERE id = ?', [ajeno]);
    assert.strictEqual(Number(fila.activo), 1, 'responder «no» deja al cliente activo');
  });

  test('el plan fusiona los repetidos entre clientes ajenos y no los desactiva dos veces', () => {
    const ahora = new Date();
    const plan = planificarConsolidacion(
      [
        { id: 1, nombre: 'Cliente Ajeno SA', activo: 1, creado_en: ahora, clave: null, con_documentos: 0 },
        { id: 2, nombre: 'CLIENTE AJENO SA ', activo: 1, creado_en: ahora, clave: null, con_documentos: 3 },
        { id: 3, nombre: 'Cliente Ajéno SA', activo: 0, creado_en: ahora, clave: null, con_documentos: 0 },
        { id: 4, nombre: 'Otro Distinto SA', activo: 1, creado_en: ahora, clave: null, con_documentos: 0 },
      ],
      [canonico]
    );
    assert.strictEqual(plan.grupos.length, 1, 'un grupo de repetidos entre ajenos');
    assert.strictEqual(plan.grupos[0].ajeno, true);
    assert.strictEqual(plan.grupos[0].conservar.id, 2, 'se conserva el que tiene documentos');
    assert.deepStrictEqual(plan.grupos[0].fusionar.map((f) => f.id), [1, 3]);
    assert.deepStrictEqual(
      plan.desactivar.map((f) => f.id),
      [2, 4],
      'los fusionados no se desactivan: ya no existirán'
    );
    assert.deepStrictEqual(plan.faltantes, [canonico], 'el nombre de la lista sin clientes se reporta');
  });

  test('aplicar sin lista de ids ni --todo-el-catalogo se rechaza antes de tocar nada', async () => {
    await assert.rejects(
      consolidarClientes({ canonicos: [canonico], aplicar: true, aprobar: async () => true }),
      /falta indicar a qué clientes afecta/
    );
  });

  test('si ningún cliente coincide con un nombre de la lista no se desactiva el catálogo', async () => {
    const ajeno = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [otroFaltante])).insertId;
    await assert.rejects(
      consolidarClientes({
        canonicos: [inexistente],
        aplicar: true,
        aprobar: async () => true,
        aprobarDesactivar: async () => true,
        limitarA: [ajeno],
      }),
      /no hay ningún cliente para/
    );
    const [fila] = await query('SELECT activo FROM clientes WHERE id = ?', [ajeno]);
    assert.strictEqual(Number(fila.activo), 1, 'sigue activo');

    const plan = await consolidarClientes({
      canonicos: [inexistente],
      aplicar: true,
      aprobar: async () => true,
      aprobarDesactivar: async () => true,
      limitarA: [ajeno],
      permitirFaltantes: true,
    });
    assert.deepStrictEqual(plan.desactivar.map((f) => f.id), [ajeno], 'con la bandera explícita sí aplica');
  });

  test('si la variante lleva una actividad con otro contador, se aborta sin cambiar nada', async () => {
    const contadorA = await crearUsuarioDePrueba('contador');
    const contadorB = await crearUsuarioDePrueba('contador');
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonicoChoque])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [varianteChoque])).insertId;
    const tipo = (await query('INSERT INTO tipos_actividad (usuario_id, nombre, creado_en) VALUES (?, ?, NOW())', [
      contadorA.id,
      `ZZ TEST TIPO CHOQUE ${SUFIJO}`,
    ])).insertId;
    await query('INSERT INTO cartera_actividad (usuario_id, cliente_id, tipo_id, creado_en) VALUES (?, ?, ?, NOW()), (?, ?, ?, NOW())', [
      contadorA.id,
      conservar,
      tipo,
      contadorB.id,
      fusionar,
      tipo,
    ]);

    await assert.rejects(
      consolidarClientes({
        canonicos: [canonicoChoque],
        aplicar: true,
        aprobar: async () => true,
        limitarA: [conservar, fusionar],
      }),
      /misma actividad con otro contador/
    );

    const existentes = await query('SELECT id FROM clientes WHERE id IN (?, ?)', [conservar, fusionar]);
    assert.strictEqual(existentes.length, 2, 'la variante no se borró');
    const filas = await query('SELECT usuario_id, cliente_id FROM cartera_actividad WHERE tipo_id = ? ORDER BY cliente_id', [tipo]);
    assert.strictEqual(filas.length, 2, 'las dos asignaciones siguen en su sitio');
  });

  test('el mapa del importador apunta al cliente que quedó y pasa a «ligado»', async () => {
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonicoMapa])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [varianteMapa])).insertId;
    await query("INSERT INTO unificacion_mapa (tabla, id_origen, id_destino, accion, creado_en) VALUES ('clientes', ?, ?, 'insertado', NOW())", [
      ID_ORIGEN_MAPA,
      fusionar,
    ]);

    await consolidarClientes({
      canonicos: [canonicoMapa],
      aplicar: true,
      aprobar: async () => true,
      limitarA: [conservar, fusionar],
    });

    const [fila] = await query('SELECT id_destino, accion FROM unificacion_mapa WHERE tabla = ? AND id_origen = ?', ['clientes', ID_ORIGEN_MAPA]);
    assert.strictEqual(Number(fila.id_destino), conservar, 'ya no apunta al cliente borrado');
    assert.strictEqual(fila.accion, 'ligado', 'deshacer nunca borrará a un cliente que ya existía');
  });

  test('si el catálogo cambió entre la vista previa y la escritura, no se aplica nada', async () => {
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonicoObsoleto])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [varianteObsoleto])).insertId;

    await assert.rejects(
      consolidarClientes({
        canonicos: [canonicoObsoleto],
        aplicar: true,
        // Mientras «se piensa» la respuesta, alguien renombra a la variante.
        aprobar: async () => {
          await query('UPDATE clientes SET nombre = ? WHERE id = ?', [varianteObsoletoRenombrada, fusionar]);
          return true;
        },
        limitarA: [conservar, fusionar],
      }),
      /el catálogo cambió desde la vista previa/
    );
    const filas = await query('SELECT id FROM clientes WHERE id IN (?, ?)', [conservar, fusionar]);
    assert.strictEqual(filas.length, 2, 'no se fusionó nada');
  });

  test('el contador conserva su fecha de asignación más antigua y las juntas siguen ligadas al cliente', async () => {
    const contador = await crearUsuarioDePrueba('contador');
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonicoClaves])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [varianteClaves])).insertId;
    await query("INSERT INTO cliente_contador (cliente_id, usuario_id, asignado_en) VALUES (?, ?, '2026-06-01 00:00:00.000'), (?, ?, '2020-01-01 00:00:00.000')", [
      conservar,
      contador.id,
      fusionar,
      contador.id,
    ]);
    await query(
      'INSERT INTO juntas (titulo, inicio, fin, creado_por, creado_en, actualizado_en, cliente) VALUES (?, NOW(), NOW(), ?, NOW(), NOW(), ?)',
      [`ZZ TEST JUNTA ${SUFIJO}`, contador.id, varianteClaves]
    );

    await consolidarClientes({
      canonicos: [canonicoClaves],
      aplicar: true,
      aprobar: async () => true,
      limitarA: [conservar, fusionar],
    });

    const [vinculo] = await query('SELECT asignado_en FROM cliente_contador WHERE cliente_id = ? AND usuario_id = ?', [conservar, contador.id]);
    assert.strictEqual(new Date(vinculo.asignado_en).getFullYear(), 2020, 'gana la asignación más antigua');
    const [junta] = await query('SELECT cliente FROM juntas WHERE creado_por = ?', [contador.id]);
    assert.strictEqual(junta.cliente, canonicoClaves, 'el texto de la junta se actualizó');
  });

  test('si el conservado ya tiene otra clave, la de la variante se descarta y queda en la bitácora', async () => {
    const nombreUno = `ZZ TEST CLAVES B ${SUFIJO} SA DE CV`;
    const nombreDos = `zz test claves b ${SUFIJO}, S.A. de C.V.`;
    const conservar = (await query('INSERT INTO clientes (usuario_id, clave, nombre, activo, creado_en) VALUES (NULL, ?, ?, 1, NOW())', [claveUno, nombreUno])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, clave, nombre, activo, creado_en) VALUES (NULL, ?, ?, 1, NOW())', [claveDos, nombreDos])).insertId;
    const lineas = [];
    const restaurar = configurarSalida((linea) => lineas.push(linea));
    try {
      await consolidarClientes({
        canonicos: [nombreUno],
        aplicar: true,
        aprobar: async () => true,
        limitarA: [conservar, fusionar],
      });
    } finally {
      restaurar();
    }
    const [fila] = await query('SELECT clave FROM clientes WHERE id = ?', [conservar]);
    assert.strictEqual(fila.clave, claveUno, 'el conservado mantiene su clave');
    const eventos = lineas.map((linea) => JSON.parse(linea));
    const descartado = eventos.find((e) => e.evento === 'consolidar_clientes_dato_descartado');
    assert.ok(descartado, 'la clave descartada queda en la bitácora');
    assert.strictEqual(descartado.campos, 'clave');
    assert.ok(eventos.some((e) => e.evento === 'consolidar_clientes_grupo'), 'cada grupo aplicado se registra');
    await query('DELETE FROM clientes WHERE id = ?', [conservar]);
  });

  describe('rebanada 63d: las filas ligadas por id se mueven con el cliente', () => {
    const canonicoId = `ZZ TEST POR ID ${SUFIJO} SA DE CV`;
    const varianteId = `zz test por id ${SUFIJO}, S.A. de C.V.`;
    const canonicoSoloNulos = `ZZ TEST POR ID B ${SUFIJO} SA DE CV`;
    const varianteSoloNulos = `zz test por id b ${SUFIJO}, S.A. de C.V.`;
    const canonicoRen = `ZZ TEST REN ID ${SUFIJO} SA DE CV`;
    const varianteRen = `zz test ren id ${SUFIJO}, S.A. de C.V.`;
    const tituloJunta = `ZZ TEST JUNTA 63D ${SUFIJO}`;
    const expediente = `ZZ63D-${SUFIJO}`;

    const insertarCliente = async (nombre) =>
      (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [nombre])).insertId;
    const insertarCaso = async (contadorId, texto, clienteId) =>
      (await query('INSERT INTO casos (contador_id, cliente, cliente_id, estado, prioridad) VALUES (?, ?, ?, ?, ?)', [contadorId, texto, clienteId, 'Pendiente', 'Media'])).insertId;
    const insertarAuditoria = async (contadorId, texto, clienteId) =>
      (
        await query(
          `INSERT INTO auditorias (Cliente, cliente_id, No_Expediente, Dependencia, TipoAud, Estatal, FechaPeriodo_inicio, FechaPeriodo_final,
             FechaInicio, FechaVencimiento, CreadoPor, CreadoEn, ActualizadoEn)
           VALUES (?, ?, ?, 'Dep', 'Fiscal', 0, '2026-01-01', '2026-06-30', '2026-07-01', '2026-08-01', ?, NOW(), NOW())`,
          [texto, clienteId, expediente, contadorId]
        )
      ).insertId;
    const insertarJunta = async (contadorId, texto, clienteId) =>
      (
        await query(
          'INSERT INTO juntas (titulo, inicio, fin, creado_por, creado_en, actualizado_en, cliente, cliente_id) VALUES (?, NOW(), NOW(), ?, NOW(), NOW(), ?, ?)',
          [tituloJunta, contadorId, texto, clienteId]
        )
      ).insertId;
    const filaDe = async (tabla, columnaId, columnaTexto, id) =>
      (await query(`SELECT ${columnaTexto} AS texto, cliente_id FROM ${tabla} WHERE ${columnaId} = ?`, [id]))[0];
    const TABLAS = [
      ['casos', 'id', 'cliente'],
      ['auditorias', 'IdAuditoria', 'Cliente'],
      ['juntas', 'id', 'cliente'],
    ];

    after(async () => {
      const nombres = [canonicoId, varianteId, canonicoSoloNulos, varianteSoloNulos, canonicoRen, varianteRen];
      await query('DELETE FROM juntas WHERE titulo = ?', [tituloJunta]);
      await query('DELETE FROM auditorias WHERE No_Expediente = ?', [expediente]);
      await query(`DELETE FROM clientes WHERE nombre IN (${nombres.map(() => '?').join(', ')})`, nombres);
    });

    test('al fusionar, casos, auditorías y juntas con cliente_id pasan al conservado aunque su texto sea distinto', async () => {
      const contador = await crearUsuarioDePrueba('contador');
      const conservar = await insertarCliente(canonicoId);
      const fusionar = await insertarCliente(varianteId);
      const ids = [
        await insertarCaso(contador.id, 'texto libre que no coincide', fusionar),
        await insertarAuditoria(contador.id, 'texto libre que no coincide', fusionar),
        await insertarJunta(contador.id, 'texto libre que no coincide', fusionar),
      ];

      await consolidarClientes({
        canonicos: [canonicoId],
        aplicar: true,
        aprobar: async () => true,
        limitarA: [conservar, fusionar],
      });

      for (const [indice, [tabla, columnaId, columnaTexto]] of TABLAS.entries()) {
        const fila = await filaDe(tabla, columnaId, columnaTexto, ids[indice]);
        assert.strictEqual(Number(fila.cliente_id), conservar, `${tabla}: cliente_id pasa al conservado`);
        assert.strictEqual(fila.texto, canonicoId, `${tabla}: la copia del nombre queda con el nombre del conservado`);
      }
    });

    test('el texto solo se reescribe en filas sin cliente_id; una fila ligada a otro cliente no se toca', async () => {
      const contador = await crearUsuarioDePrueba('contador');
      const otroCliente = await crearClienteDePrueba(contador.id);
      const conservar = await insertarCliente(canonicoSoloNulos);
      const fusionar = await insertarCliente(varianteSoloNulos);
      const sinLigar = await insertarCaso(contador.id, varianteSoloNulos, null);
      const deOtro = await insertarCaso(contador.id, varianteSoloNulos, otroCliente.id);

      await consolidarClientes({
        canonicos: [canonicoSoloNulos],
        aplicar: true,
        aprobar: async () => true,
        limitarA: [conservar, fusionar],
      });

      const fila = await filaDe('casos', 'id', 'cliente', sinLigar);
      assert.strictEqual(fila.texto, canonicoSoloNulos, 'el texto de la fila sin ligar se actualiza');
      assert.strictEqual(fila.cliente_id, null, 'sigue sin cliente_id: solo la persona decide ligarla');
      const ajena = await filaDe('casos', 'id', 'cliente', deOtro);
      assert.strictEqual(ajena.texto, varianteSoloNulos, 'la fila ligada a otro cliente no se reescribe');
      assert.strictEqual(Number(ajena.cliente_id), otroCliente.id);
    });

    test('al renombrar al conservado, sus filas ligadas por id siguen ligadas y su copia del nombre se actualiza', async () => {
      const contador = await crearUsuarioDePrueba('contador');
      const unico = await insertarCliente(varianteRen);
      const ids = [
        await insertarCaso(contador.id, 'texto antiguo distinto', unico),
        await insertarAuditoria(contador.id, 'texto antiguo distinto', unico),
        await insertarJunta(contador.id, 'texto antiguo distinto', unico),
      ];
      const sinLigar = await insertarCaso(contador.id, varianteRen, null);

      await consolidarClientes({
        canonicos: [canonicoRen],
        aplicar: true,
        aprobar: async () => true,
        limitarA: [unico],
      });

      const [cliente] = await query('SELECT nombre FROM clientes WHERE id = ?', [unico]);
      assert.strictEqual(cliente.nombre, canonicoRen);
      for (const [indice, [tabla, columnaId, columnaTexto]] of TABLAS.entries()) {
        const fila = await filaDe(tabla, columnaId, columnaTexto, ids[indice]);
        assert.strictEqual(Number(fila.cliente_id), unico, `${tabla}: sigue ligado por id`);
        assert.strictEqual(fila.texto, canonicoRen, `${tabla}: la copia del nombre sigue al cliente`);
      }
      const huerfano = await filaDe('casos', 'id', 'cliente', sinLigar);
      assert.strictEqual(huerfano.texto, canonicoRen, 'la fila sin ligar se actualiza por nombre, como antes');
      assert.strictEqual(huerfano.cliente_id, null);
    });
  });

  describe('rebanada 150: los cumplimientos de la variante no se pierden', () => {
    const PERIODO = '2026-05';
    const nombresUsados = [];
    const crearPar = async (etiqueta) => {
      const canonicoPar = `ZZ TEST ${etiqueta} ${SUFIJO} SA DE CV`;
      const variantePar = `zz test ${etiqueta.toLowerCase()} ${SUFIJO}, S.A. de C.V.`;
      nombresUsados.push(canonicoPar, variantePar);
      const ids = [];
      for (const nombre of [canonicoPar, variantePar]) {
        ids.push((await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [nombre])).insertId);
      }
      return { canonicoPar, conservar: ids[0], fusionar: ids[1] };
    };
    const obligaciones = async (cuantas) =>
      (await query('SELECT id FROM cumplimiento_obligaciones ORDER BY id LIMIT ?', [cuantas])).map((fila) => fila.id);
    const asignar = (clienteId, obligacionId) =>
      query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [clienteId, obligacionId]);
    const insertarCelda = async (clienteId, obligacionId, { periodo = PERIODO, estado = 'pendiente', observaciones = null, usuarioId = null, fechaCumplimiento = null } = {}) =>
      (
        await query(
          `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite, observaciones, actualizado_por, fecha_cumplimiento, actualizado_en)
           VALUES (?, ?, ?, ?, '2026-06-17', ?, ?, ?, '2026-05-20 10:00:00')`,
          [clienteId, obligacionId, periodo, estado, observaciones, usuarioId, fechaCumplimiento]
        )
      ).insertId;
    const insertarHistorial = async (clienteId, obligacionId, usuarioId, estado, periodo = PERIODO) =>
      (
        await query(
          `INSERT INTO cumplimientos_historial (cliente_id, obligacion_id, periodo, usuario_id, origen, estado_nuevo)
           VALUES (?, ?, ?, ?, 'celda', ?)`,
          [clienteId, obligacionId, periodo, usuarioId, estado]
        )
      ).insertId;
    const fusionarPar = ({ canonicoPar, conservar, fusionar }) =>
      consolidarClientes({ canonicos: [canonicoPar], aplicar: true, aprobar: async () => true, limitarA: [conservar, fusionar] });

    after(async () => {
      if (nombresUsados.length === 0) return;
      await query(`DELETE FROM clientes WHERE nombre IN (${nombresUsados.map(() => '?').join(', ')})`, nombresUsados);
    });

    test('sin conflicto, las obligaciones, las celdas y el historial pasan al conservado', async () => {
      const contador = await crearUsuarioDePrueba('contador');
      const par = await crearPar('CUMPLE');
      const [comun, soloVariante] = await obligaciones(2);
      await asignar(par.conservar, comun);
      await asignar(par.fusionar, comun);
      await asignar(par.fusionar, soloVariante);
      const celda = await insertarCelda(par.fusionar, soloVariante, {
        estado: 'presentado',
        observaciones: 'zz_test_ acuse',
        usuarioId: contador.id,
      });
      const cambio = await insertarHistorial(par.fusionar, soloVariante, contador.id, 'presentado');

      await fusionarPar(par);

      const asignadas = await query('SELECT obligacion_id FROM cliente_obligaciones WHERE cliente_id = ? ORDER BY obligacion_id', [par.conservar]);
      const celdas = await query("SELECT cliente_id, estado, observaciones, actualizado_por, DATE_FORMAT(actualizado_en, '%Y-%m-%d %H:%i:%s') AS actualizado_en FROM cumplimientos WHERE id = ?", [celda]);
      const historial = await query('SELECT cliente_id FROM cumplimientos_historial WHERE id = ?', [cambio]);
      assert.deepStrictEqual(
        { asignadas: asignadas.map((fila) => fila.obligacion_id), celdas: celdas.map((fila) => ({ ...fila })), historial: historial.map((fila) => fila.cliente_id) },
        {
          asignadas: [comun, soloVariante],
          celdas: [{ cliente_id: par.conservar, estado: 'presentado', observaciones: 'zz_test_ acuse', actualizado_por: contador.id, actualizado_en: '2026-05-20 10:00:00' }],
          historial: [par.conservar],
        }
      );
    });

    test('con la misma obligación y mes gana la celda capturada; si lo están las dos, la del conservado, y se informa', async () => {
      const contador = await crearUsuarioDePrueba('contador');
      const par = await crearPar('CONFLICTO');
      const [obligacion] = await obligaciones(1);
      await asignar(par.conservar, obligacion);
      await asignar(par.fusionar, obligacion);
      const usuarioId = contador.id;
      // [periodo, celda del conservado, celda de la variante, quién debe quedar]
      const casos = [
        ['2026-01', {}, { estado: 'presentado', usuarioId }, 'variante'],
        ['2026-02', { estado: 'pagado', usuarioId }, {}, 'conservado'],
        ['2026-03', {}, {}, 'conservado'],
        ['2026-04', { estado: 'pagado', usuarioId }, { estado: 'en_proceso', observaciones: 'zz_test_ nota', usuarioId }, 'conservado'],
        ['2026-05', { estado: 'pagado', usuarioId }, { estado: 'pagado', usuarioId }, 'conservado'],
        // Capturadas por una cuenta que ya se borró: `actualizado_por` queda en NULL.
        ['2026-06', {}, { estado: 'presentado' }, 'variante'],
        ['2026-07', {}, { observaciones: 'zz_test_ sin cuenta' }, 'variante'],
        ['2026-09', {}, { fechaCumplimiento: '2026-10-05' }, 'variante'],
        ['2026-10', {}, { usuarioId }, 'variante'],
      ];
      const esperadas = [];
      for (const [periodo, propia, ajena, gana] of casos) {
        const idPropia = await insertarCelda(par.conservar, obligacion, { periodo, ...propia });
        const idAjena = await insertarCelda(par.fusionar, obligacion, { periodo, ...ajena });
        esperadas.push([periodo, gana === 'variante' ? idAjena : idPropia]);
      }
      // Solo el historial dice que alguien la trabajó (la regresó a pendiente y su cuenta se borró).
      await insertarCelda(par.conservar, obligacion, { periodo: '2026-08' });
      const regresada = await insertarCelda(par.fusionar, obligacion, { periodo: '2026-08' });
      esperadas.push(['2026-08', regresada]);
      const cambios = [
        await insertarHistorial(par.fusionar, obligacion, null, 'pendiente', '2026-08'),
        await insertarHistorial(par.conservar, obligacion, usuarioId, 'pagado', '2026-04'),
        await insertarHistorial(par.fusionar, obligacion, usuarioId, 'en_proceso', '2026-04'),
      ];

      const lineas = [];
      const restaurar = configurarSalida((linea) => lineas.push(linea));
      let resultado;
      try {
        resultado = await fusionarPar(par);
      } finally {
        restaurar();
      }

      const celdas = await query('SELECT id, periodo FROM cumplimientos WHERE cliente_id = ? ORDER BY periodo', [par.conservar]);
      assert.deepStrictEqual(celdas.map((fila) => [fila.periodo, fila.id]), esperadas.sort());
      const historial = await query('SELECT id FROM cumplimientos_historial WHERE cliente_id = ? ORDER BY id', [par.conservar]);
      assert.deepStrictEqual(historial.map((fila) => Number(fila.id)), cambios.map(Number), 'el historial de los dos se conserva');
      assert.deepStrictEqual(resultado.conflictos, [
        {
          conservar: par.conservar,
          fuente: par.fusionar,
          obligacion_id: obligacion,
          periodo: '2026-04',
          conservada: { estado: 'pagado', fecha_limite: '2026-06-17', fecha_cumplimiento: null, observaciones: null },
          descartada: { estado: 'en_proceso', fecha_limite: '2026-06-17', fecha_cumplimiento: null, observaciones: 'zz_test_ nota' },
        },
      ]);
      const avisos = lineas.map(String).filter((linea) => linea.includes('consolidar_clientes_cumplimiento_descartado'));
      assert.strictEqual(avisos.length, 1, 'el conflicto queda en la bitácora');
      assert.ok(!avisos[0].includes('zz_test_ nota'), 'la bitácora no lleva las observaciones');
    });
  });

  describe('rebanada 151: lo demás ligado a la variante tampoco se pierde', () => {
    const nombresUsados = [];
    const nombreProyecto = `zz_test_ proyecto ${SUFIJO}`;
    const nombreGrupo = `zz_test_ grupo ${SUFIJO}`;
    const PERIODO = mesDeTrabajo();
    const crearPar = async (etiqueta, propio = {}, ajeno = {}) => {
      const canonicoPar = `ZZ TEST ${etiqueta} ${SUFIJO} SA DE CV`;
      const variantePar = `zz test ${etiqueta.toLowerCase()} ${SUFIJO}, S.A. de C.V.`;
      nombresUsados.push(canonicoPar, variantePar);
      const ids = [];
      for (const [nombre, datos] of [[canonicoPar, propio], [variantePar, ajeno]]) {
        const { rfc = null, dictaminada = 0, grupoId = null, provisional = 0, clave = null } = datos;
        ids.push(
          (
            await query(
              `INSERT INTO clientes (usuario_id, nombre, activo, creado_en, rfc, dictaminada, grupo_id, provisional, clave)
               VALUES (NULL, ?, 1, NOW(), ?, ?, ?, ?, ?)`,
              [nombre, rfc, dictaminada, grupoId, provisional, clave]
            )
          ).insertId
        );
      }
      return { canonicoPar, conservar: ids[0], fusionar: ids[1] };
    };
    const fusionarPar = ({ canonicoPar, conservar, fusionar }) =>
      consolidarClientes({ canonicos: [canonicoPar], aplicar: true, aprobar: async () => true, limitarA: [conservar, fusionar] });

    after(async () => {
      await query('DELETE FROM proyectos WHERE nombre = ?', [nombreProyecto]);
      await query("DELETE FROM sat_revisiones WHERE folio_32d = ?", [`zz_test_${SUFIJO}`]);
      await query('DELETE FROM sat_solicitudes_efirma WHERE nombre_cliente = ?', [`zz_test_ ${SUFIJO}`]);
      await query("DELETE FROM imss_opiniones WHERE rfc = 'ZZT010101AAA'");
      if (nombresUsados.length) {
        await query(`DELETE FROM clientes WHERE nombre IN (${nombresUsados.map(() => '?').join(', ')})`, nombresUsados);
      }
      // Sus borradores se van en cascada.
      await query('DELETE FROM grupos_clientes WHERE nombre = ?', [nombreGrupo]);
    });

    test('los proyectos, las revisiones del SAT, las solicitudes de e.firma y el grupo pasan al conservado', async () => {
      const contador = await crearUsuarioDePrueba('contador');
      const grupoId = (await query('INSERT INTO grupos_clientes (nombre) VALUES (?)', [nombreGrupo])).insertId;
      const clave = 'W' + Math.random().toString(36).slice(2, 5);
      const par = await crearPar('LIGADOS', { provisional: 1 }, { grupoId, clave });
      const proyecto = (
        await query(
          `INSERT INTO proyectos (nombre, cliente_id, responsable_id, fecha_inicio, creado_por, actualizado_en)
           VALUES (?, ?, ?, '2026-01-01', ?, '2026-05-20 10:00:00')`,
          [nombreProyecto, par.fusionar, contador.id, contador.id]
        )
      ).insertId;
      const revision = (
        await query(
          "INSERT INTO sat_revisiones (rfc, cliente_id, fecha_revision, folio_32d, actualizado_en) VALUES ('ZZT010101AAA', ?, NOW(), ?, '2026-05-20 10:00:00')",
          [par.fusionar, `zz_test_${SUFIJO}`]
        )
      ).insertId;
      const solicitud = (
        await query("INSERT INTO sat_solicitudes_efirma (rfc, cliente_id, nombre_cliente, estado) VALUES ('ZZT010101AAA', ?, ?, 'vencida')", [
          par.fusionar,
          `zz_test_ ${SUFIJO}`,
        ])
      ).insertId;

      const opinionImss = (
        await query("INSERT INTO imss_opiniones (rfc, cliente_id, dia, fecha_consulta, archivo) VALUES ('ZZT010101AAA', ?, CURDATE(), NOW(), 'zz/x.pdf')", [
          par.fusionar,
        ])
      ).insertId;

      await fusionarPar(par);

      const duenoDe = async (tabla, id) => (await query(`SELECT cliente_id FROM ${tabla} WHERE id = ?`, [id]))[0].cliente_id;
      assert.deepStrictEqual(
        {
          opinionImss: await duenoDe('imss_opiniones', opinionImss),
          proyecto: await duenoDe('proyectos', proyecto),
          revision: await duenoDe('sat_revisiones', revision),
          solicitud: await duenoDe('sat_solicitudes_efirma', solicitud),
        },
        { opinionImss: par.conservar, proyecto: par.conservar, revision: par.conservar, solicitud: par.conservar }
      );
      for (const [tabla, id] of [['proyectos', proyecto], ['sat_revisiones', revision]]) {
        const [fila] = await query(`SELECT DATE_FORMAT(actualizado_en, '%Y-%m-%d') AS dia FROM ${tabla} WHERE id = ?`, [id]);
        assert.strictEqual(fila.dia, '2026-05-20', `${tabla}: fusionar no cuenta como una edición`);
      }
      const [cliente] = await query('SELECT grupo_id, clave, provisional FROM clientes WHERE id = ?', [par.conservar]);
      assert.deepStrictEqual({ ...cliente }, { grupo_id: grupoId, clave, provisional: 0 }, 'hereda el grupo y, con clave, deja de ser provisional');
    });

    test('los accesos a portales pasan al conservado; el acceso repetido se queda sin cliente', async () => {
      const par = await crearPar('PORTALES');
      const acceso = async (clienteId, identificador) =>
        (await query("INSERT INTO cliente_accesos (cliente_id, portal, identificador) VALUES (?, 'infonavit', ?)", [clienteId, identificador])).insertId;
      const repetido = await acceso(par.conservar, 'A1234567890');
      const sobra = await acceso(par.fusionar, 'A1234567890');
      const propio = await acceso(par.fusionar, 'B1234567890');

      try {
        await fusionarPar(par);

        const filas = await query('SELECT id, cliente_id FROM cliente_accesos WHERE id IN (?, ?, ?) ORDER BY id', [repetido, sobra, propio]);
        assert.deepStrictEqual(
          filas.map((f) => [f.id, f.cliente_id]),
          [[repetido, par.conservar], [sobra, null], [propio, par.conservar]]
        );
      } finally {
        await query('DELETE FROM cliente_accesos WHERE id IN (?, ?, ?)', [repetido, sobra, propio]);
      }
    });

    test('el borrador de la variante pasa al conservado; si los dos tienen, queda el más reciente y se informa', async () => {
      const usuario = await crearUsuarioDePrueba('contador');
      const [{ id: grupoId }] = await query('SELECT id FROM grupos_clientes WHERE nombre = ?', [nombreGrupo]);
      const insertarBorrador = async (clave, clienteId, grupo, datos, fecha) =>
        (
          await query('INSERT INTO documento_borradores (usuario_id, clave, cliente_id, grupo_id, datos, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [
            usuario.id,
            clave,
            clienteId,
            grupo,
            JSON.stringify(datos),
            fecha,
          ])
        ).insertId;
      const leer = async (id) => {
        const [fila] = await query(
          "SELECT clave, cliente_id, datos, DATE_FORMAT(updated_at, '%Y-%m-%d') AS dia FROM documento_borradores WHERE id = ?",
          [id]
        );
        return fila && { ...fila, datos: JSON.parse(fila.datos) };
      };

      const solo = await crearPar('BORRADOR');
      const unico = await insertarBorrador(`c${solo.fusionar}`, solo.fusionar, null, { asunto: 'zz_test_', cliente: solo.fusionar }, '2026-05-20');
      const deGrupo = await insertarBorrador(
        `g${grupoId}`,
        null,
        grupoId,
        { cliente: solo.fusionar, clientesGrupo: [solo.conservar, solo.fusionar] },
        '2026-05-21'
      );
      const { borradoresDescartados } = await fusionarPar(solo);
      assert.deepStrictEqual(borradoresDescartados, []);
      assert.deepStrictEqual(await leer(unico), {
        clave: `c${solo.conservar}`,
        cliente_id: solo.conservar,
        datos: { asunto: 'zz_test_', cliente: solo.conservar },
        dia: '2026-05-20',
      });
      assert.deepStrictEqual(
        await leer(deGrupo),
        { clave: `g${grupoId}`, cliente_id: null, datos: { cliente: solo.conservar, clientesGrupo: [solo.conservar] }, dia: '2026-05-21' },
        'el borrador de un grupo deja de apuntar a la variante'
      );

      for (const [etiqueta, diaPropio, diaAjeno] of [['BORRADORES A', '2026-05-01', '2026-05-02'], ['BORRADORES B', '2026-05-02', '2026-05-01']]) {
        const par = await crearPar(etiqueta);
        const propio = await insertarBorrador(`c${par.conservar}`, par.conservar, null, { asunto: 'propio' }, diaPropio);
        const ajeno = await insertarBorrador(`c${par.fusionar}`, par.fusionar, null, { asunto: 'ajeno' }, diaAjeno);
        const ganaAjeno = diaAjeno > diaPropio;
        const plan = await fusionarPar(par);
        assert.strictEqual(await leer(ganaAjeno ? propio : ajeno), undefined);
        const queda = await leer(ganaAjeno ? ajeno : propio);
        assert.strictEqual(queda.clave, `c${par.conservar}`);
        assert.strictEqual(queda.cliente_id, par.conservar);
        assert.deepStrictEqual(plan.borradoresDescartados, [
          { conservar: par.conservar, fuente: par.fusionar, datos: { asunto: ganaAjeno ? 'propio' : 'ajeno' } },
        ]);
      }
    });

    test('el REPSE de la variante no se pierde: queda la consulta más reciente del RFC final y la marca del conservado', async () => {
      const RFC = 'ZZT010101AAA';
      const OTRO_RFC = 'ZZT020202BBB';
      // [etiqueta, RFC de cada cliente, fila de cada uno (requiere, RFC consultado, folio, día), lo que debe quedar]
      const casos = [
        ['REPSE SOLO', [RFC, null], [null, [1, RFC, 'F-AJENO', '2026-05-01']], [1, 'F-AJENO', '2026-05-01'], false],
        ['REPSE HEREDA RFC', [null, RFC], [[null, OTRO_RFC, 'F-PROPIO', '2026-05-09'], [0, RFC, 'F-AJENO', '2026-05-01']], [0, 'F-AJENO', '2026-05-01'], false],
        ['REPSE RECIENTE', [RFC, RFC], [[1, RFC, 'F-PROPIO', '2026-05-01'], [0, RFC, 'F-AJENO', '2026-05-02']], [1, 'F-AJENO', '2026-05-02'], true],
        ['REPSE NO', [RFC, RFC], [[0, RFC, 'F-PROPIO', '2026-05-02'], [1, RFC, 'F-AJENO', '2026-05-01']], [0, 'F-PROPIO', '2026-05-02'], true],
        ['REPSE OTRO RFC', [RFC, OTRO_RFC], [[null, RFC, 'F-PROPIO', '2026-05-01'], [1, OTRO_RFC, 'F-AJENO', '2026-05-02']], [1, 'F-PROPIO', '2026-05-01'], false],
        ['REPSE PROPIO', [RFC, null], [[1, RFC, 'F-PROPIO', '2026-05-01'], null], [1, 'F-PROPIO', '2026-05-01'], false],
      ];
      for (const [etiqueta, [rfcPropio, rfcAjeno], filas, esperado, avisa] of casos) {
        const par = await crearPar(etiqueta, { rfc: rfcPropio }, { rfc: rfcAjeno });
        for (const [i, clienteId] of [par.conservar, par.fusionar].entries()) {
          if (!filas[i]) continue;
          const [requiere, rfc, folioRepse, dia] = filas[i];
          await query(
            'INSERT INTO repse_registros (cliente_id, requiere, rfc_consultado, resultado, folio, consultado_en) VALUES (?, ?, ?, ?, ?, ?)',
            [clienteId, requiere, rfc, rfc && 'vigente', folioRepse, dia]
          );
        }
        const lineas = [];
        const restaurar = configurarSalida((linea) => lineas.push(String(linea)));
        try {
          await fusionarPar(par);
        } finally {
          restaurar();
        }
        const quedan = await query(
          "SELECT cliente_id, requiere, folio, DATE_FORMAT(consultado_en, '%Y-%m-%d') AS dia FROM repse_registros WHERE cliente_id IN (?, ?)",
          [par.conservar, par.fusionar]
        );
        assert.deepStrictEqual(
          quedan.map((fila) => [fila.cliente_id, fila.requiere, fila.folio, fila.dia]),
          [[par.conservar, ...esperado]],
          etiqueta
        );
        assert.strictEqual(lineas.some((linea) => linea.includes('requiere_repse')), avisa, `${etiqueta}: aviso de marca descartada`);
      }
    });

    test('la marca de la descarga del IMSS pasa al conservado, que gana si las dos están definidas', async () => {
      for (const [etiqueta, propia, ajena, queda, avisa] of [
        ['IMSS HEREDA', null, 1, 1, false],
        ['IMSS SIN FILA', undefined, 1, 1, false],
        ['IMSS NO', 0, 1, 0, true],
        ['IMSS PROPIA', 1, undefined, 1, false],
      ]) {
        const par = await crearPar(etiqueta, {}, {});
        for (const [clienteId, requiere] of [[par.conservar, propia], [par.fusionar, ajena]]) {
          if (requiere !== undefined) await query('INSERT INTO imss_clientes (cliente_id, requiere) VALUES (?, ?)', [clienteId, requiere]);
        }
        const lineas = [];
        const restaurar = configurarSalida((linea) => lineas.push(String(linea)));
        try {
          await fusionarPar(par);
        } finally {
          restaurar();
        }
        const filas = await query('SELECT cliente_id, requiere FROM imss_clientes WHERE cliente_id IN (?, ?)', [par.conservar, par.fusionar]);
        assert.deepStrictEqual(filas.map((f) => [f.cliente_id, f.requiere]), [[par.conservar, queda]], etiqueta);
        assert.strictEqual(lineas.some((linea) => linea.includes('descarga_imss')), avisa, etiqueta);
      }
    });

    test('la elección de no descargar la constancia y la 32-D pasa al conservado, que gana si las dos están definidas', async () => {
      for (const [etiqueta, propia, ajena, queda, avisa] of [
        ['SAT HEREDA', undefined, 0, 0, true], // sin fila es «Sí»: el cambio se avisa
        ['SAT SI', 1, 0, 1, true],
        ['SAT PROPIA', 0, undefined, 0, false],
      ]) {
        const par = await crearPar(etiqueta, {}, {});
        for (const [clienteId, descargar] of [[par.conservar, propia], [par.fusionar, ajena]]) {
          if (descargar !== undefined) await query('INSERT INTO sat_clientes (cliente_id, descargar) VALUES (?, ?)', [clienteId, descargar]);
        }
        const lineas = [];
        const restaurar = configurarSalida((linea) => lineas.push(String(linea)));
        try {
          await fusionarPar(par);
        } finally {
          restaurar();
        }
        const filas = await query('SELECT cliente_id, descargar FROM sat_clientes WHERE cliente_id IN (?, ?)', [par.conservar, par.fusionar]);
        assert.deepStrictEqual(filas.map((f) => [f.cliente_id, f.descargar]), [[par.conservar, queda]], etiqueta);
        assert.strictEqual(lineas.some((linea) => linea.includes('descarga_sat')), avisa, etiqueta);
      }
    });

    test('las fechas límite automáticas quedan como las del cliente fusionado; las capturadas a mano no se mueven', async () => {
      const contador = await crearUsuarioDePrueba('contador');
      const obligaciones = await query("SELECT id, nombre, dia_limite FROM cumplimiento_obligaciones WHERE nombre IN ('Pagos Definitivos de IVA', 'DIOT') ORDER BY id");
      const [una, otra] = obligaciones.map((fila) => ({ ...fila, dia_limite: 17 }));
      const originales = obligaciones.map((fila) => [fila.dia_limite, fila.id]);
      const insertar = async (clienteId, obligacion, fecha, usuarioId = null) =>
        (
          await query('INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, fecha_limite, actualizado_por) VALUES (?, ?, ?, ?, ?)', [
            clienteId,
            obligacion.id,
            PERIODO,
            fecha,
            usuarioId,
          ])
        ).insertId;
      const fechaDe = async (id) =>
        (await query("SELECT DATE_FORMAT(fecha_limite, '%Y-%m-%d') AS fecha FROM cumplimientos WHERE id = ?", [id]))[0].fecha;
      const RFC = 'ZZT010109AAA';
      const sinRfc = { rfc: null, dictaminada: 0 };
      const conRfc = { rfc: RFC, dictaminada: 0 };
      const dictaminado = { rfc: RFC, dictaminada: 1 };
      assert.notStrictEqual(fechaLimiteDeCliente(PERIODO, una, conRfc), fechaLimiteDeCliente(PERIODO, una, sinRfc), 'el RFC sí mueve la fecha');
      try {
        for (const [, id] of originales) await query('UPDATE cumplimiento_obligaciones SET dia_limite = 17 WHERE id = ?', [id]);

        // El conservado hereda el RFC: su propia celda gana los días adicionales.
        const hereda = await crearPar('FECHAS A', sinRfc, conRfc);
        const propia = await insertar(hereda.conservar, una, fechaLimiteDeCliente(PERIODO, una, sinRfc));
        const manual = await insertar(hereda.conservar, otra, fechaLimiteDeCliente(PERIODO, otra, sinRfc), contador.id);
        await fusionarPar(hereda);
        assert.strictEqual(await fechaDe(propia), fechaLimiteDeCliente(PERIODO, una, conRfc));
        assert.strictEqual(await fechaDe(manual), fechaLimiteDeCliente(PERIODO, otra, sinRfc), 'lo capturado no se mueve');

        // El conservado es dictaminado: la celda que llega de la variante pierde los días adicionales.
        const recibe = await crearPar('FECHAS B', dictaminado, conRfc);
        const movida = await insertar(recibe.fusionar, una, fechaLimiteDeCliente(PERIODO, una, conRfc));
        await fusionarPar(recibe);
        assert.strictEqual(await fechaDe(movida), fechaLimiteDeCliente(PERIODO, una, dictaminado));
      } finally {
        for (const valores of originales) await query('UPDATE cumplimiento_obligaciones SET dia_limite = ? WHERE id = ?', valores);
      }
    });
  });

  test('correrlo otra vez no cambia nada', async () => {
    const plan = await consolidarClientes({
      canonicos: [canonico],
      aplicar: true,
      aprobar: async () => true,
      limitarA: [conservarId, ajenoId],
    });
    assert.strictEqual(plan.grupos.length, 0);
    assert.strictEqual(plan.desactivar.length, 0);
  });
});
