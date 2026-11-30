const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { query } = require('../src/config/db');
const { seedDatabase, rellenarClienteId } = require('../src/utils/seed');
const CaseModel = require('../src/models/CaseModel');
const AuditoriaModel = require('../src/models/AuditoriaModel');
const JuntaModel = require('../src/models/JuntaModel');

/**
 * Rebanada 63a: `cliente_id` en casos, auditorías y juntas (fase expand). Sin llave foránea todavía;
 * el seed liga solo las coincidencias exactas e inequívocas y los modelos guardan el id junto con el
 * texto (que sigue siendo una copia del nombre del catálogo). Datos `zz_test_` y `ZZ TEST`.
 */

const SUFIJO = Date.now().toString(36);
const nombreA = `ZZ TEST CLIENTE ID A ${SUFIJO} SA DE CV`;
const nombreB = `ZZ TEST CLIENTE ID B ${SUFIJO} SA DE CV`;
const TABLAS = ['casos', 'auditorias', 'juntas'];

let contador;
let clienteA;
let clienteB;

const nuevoCliente = async (nombre) =>
  (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [nombre])).insertId;

const datosAuditoria = (extra = {}) => ({
  cliente: 'texto cualquiera',
  no_expediente: `ZZ-${SUFIJO}`,
  dependencia: 'Dependencia de prueba',
  tipo_auditoria: 'Fiscal',
  estatal: false,
  periodo_inicio: '2026-01-01',
  periodo_final: '2026-06-30',
  estado: 'Pendiente',
  fecha_inicio: '2026-07-01',
  fecha_vencimiento: '2026-08-01',
  descripcion: null,
  observacion: null,
  ...extra,
});

const datosJunta = (extra = {}) => ({
  titulo: `ZZ TEST JUNTA ${SUFIJO}`,
  descripcion: null,
  inicio: '2030-01-01 10:00:00',
  fin: '2030-01-01 11:00:00',
  participantes: [],
  privada: false,
  cliente: 'texto cualquiera',
  modalidad: null,
  lugar: null,
  ...extra,
});

const insertarCaso = async (cliente, clienteId = null) =>
  (
    await query(
      `INSERT INTO casos (contador_id, cliente, cliente_id, estado, prioridad, fecha_inicio, fecha_vencimiento, creado_en, actualizado_en)
       VALUES (?, ?, ?, 'Pendiente', 'Media', '2026-07-01', '2026-08-01', NOW(), NOW())`,
      [contador.id, cliente, clienteId]
    )
  ).insertId;

const insertarAuditoria = async (cliente, clienteId = null) =>
  (
    await query(
      `INSERT INTO auditorias (Cliente, cliente_id, No_Expediente, Dependencia, TipoAud, Estatal, FechaPeriodo_inicio, FechaPeriodo_final,
         FechaInicio, FechaVencimiento, CreadoPor, CreadoEn, ActualizadoEn)
       VALUES (?, ?, ?, 'Dep', 'Fiscal', 0, '2026-01-01', '2026-06-30', '2026-07-01', '2026-08-01', ?, NOW(), NOW())`,
      [cliente, clienteId, `ZZ-${SUFIJO}`, contador.id]
    )
  ).insertId;

const insertarJunta = async (cliente, clienteId = null) =>
  (
    await query(
      `INSERT INTO juntas (titulo, inicio, fin, creado_por, creado_en, actualizado_en, cliente, cliente_id)
       VALUES (?, '2030-01-01 10:00:00', '2030-01-01 11:00:00', ?, NOW(), NOW(), ?, ?)`,
      [`ZZ TEST JUNTA ${SUFIJO}`, contador.id, cliente, clienteId]
    )
  ).insertId;

const filaDe = async (tabla, idColumna, id) => (await query(`SELECT * FROM ${tabla} WHERE ${idColumna} = ?`, [id]))[0];

describe('rebanada 63a: cliente_id en casos, auditorías y juntas', () => {
  before(async () => {
    await prepararBaseDeDatos();
    contador = await crearUsuarioDePrueba('contador');
    clienteA = await nuevoCliente(nombreA);
    clienteB = await nuevoCliente(nombreB);
  });

  after(async () => {
    await query("DELETE FROM casos WHERE cliente LIKE 'ZZ TEST%' OR cliente LIKE 'zz test%' OR cliente = 'texto cualquiera'");
    await query("DELETE FROM auditorias WHERE No_Expediente = ?", [`ZZ-${SUFIJO}`]);
    await query('DELETE FROM juntas WHERE titulo = ?', [`ZZ TEST JUNTA ${SUFIJO}`]);
    await query('DELETE FROM clientes WHERE id IN (?, ?)', [clienteA, clienteB]);
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  describe('esquema', () => {
    test('las tres tablas tienen cliente_id nulo, con índice y sin llave foránea', async () => {
      for (const tabla of TABLAS) {
        const [columna] = await query(
          `SELECT IS_NULLABLE AS nulo FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'cliente_id'`,
          [tabla]
        );
        assert.ok(columna, `${tabla}.cliente_id existe`);
        assert.strictEqual(columna.nulo, 'YES', `${tabla}.cliente_id admite NULL`);
        const indices = await query(`SHOW INDEX FROM ${tabla} WHERE Column_name = 'cliente_id'`);
        assert.ok(indices.length > 0, `${tabla}.cliente_id tiene índice`);
        const llaves = await query(
          `SELECT 1 FROM information_schema.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'cliente_id' AND REFERENCED_TABLE_NAME IS NOT NULL`,
          [tabla]
        );
        assert.strictEqual(llaves.length, 0, `${tabla}.cliente_id aún no tiene llave foránea (llega en la 63d)`);
      }
    });

    test('el seed se puede repetir sin perder los vínculos ya puestos', async () => {
      const id = await insertarCaso('texto cualquiera', clienteA);
      await seedDatabase();
      const fila = await filaDe('casos', 'id', id);
      assert.strictEqual(Number(fila.cliente_id), clienteA);
      assert.strictEqual(fila.cliente, 'texto cualquiera', 'el texto no se toca');
    });
  });

  describe('rellenado de coincidencias exactas', () => {
    test('liga sin distinguir mayúsculas, acentos ni espacios finales, y deja lo demás en NULL', async () => {
      const exacto = await insertarCaso(`${nombreA.toLowerCase()}  `);
      const acento = await insertarCaso(nombreB.replace('ZZ TEST', 'ZZ TÉST'));
      const sinCoincidencia = await insertarCaso(`ZZ TEST NO EXISTE ${SUFIJO}`);
      const auditoria = await insertarAuditoria(nombreA);
      const junta = await insertarJunta(nombreB);

      const resumen = await rellenarClienteId();

      assert.strictEqual(Number((await filaDe('casos', 'id', exacto)).cliente_id), clienteA);
      assert.strictEqual(Number((await filaDe('casos', 'id', acento)).cliente_id), clienteB);
      assert.strictEqual((await filaDe('casos', 'id', sinCoincidencia)).cliente_id, null);
      assert.strictEqual(Number((await filaDe('auditorias', 'IdAuditoria', auditoria)).cliente_id), clienteA);
      assert.strictEqual(Number((await filaDe('juntas', 'id', junta)).cliente_id), clienteB);
      for (const tabla of TABLAS) {
        assert.ok(resumen[tabla].ligados >= 0 && resumen[tabla].pendientes >= 0, `${tabla} reporta sus cifras`);
      }
      assert.ok(resumen.casos.ligados >= 2, 'el resumen cuenta los casos ligados');
      assert.ok(resumen.casos.pendientes >= 1, 'el resumen cuenta el que quedó sin ligar');
    });

    test('no cambia el texto, no pisa un vínculo existente y repetirlo no liga nada nuevo', async () => {
      const texto = `${nombreA.toLowerCase()}  `;
      const ya = await insertarCaso(nombreA, clienteB);
      const exacto = await insertarCaso(texto);
      await rellenarClienteId();
      assert.strictEqual((await filaDe('casos', 'id', exacto)).cliente, texto, 'el texto sigue igual');
      assert.strictEqual(Number((await filaDe('casos', 'id', ya)).cliente_id), clienteB, 'un vínculo ya puesto no se pisa');

      const segunda = await rellenarClienteId();
      assert.strictEqual(segunda.casos.ligados, 0);
      assert.strictEqual(segunda.auditorias.ligados, 0);
      assert.strictEqual(segunda.juntas.ligados, 0);
    });
  });

  describe('modelos de casos', () => {
    test('create con cliente_id guarda el id y copia el nombre del catálogo', async () => {
      const id = await CaseModel.create({ contador_id: contador.id, cliente: 'otro texto', cliente_id: clienteA, estado: 'Pendiente', prioridad: 'Media' });
      const caso = await CaseModel.findById(id);
      assert.strictEqual(Number(caso.cliente_id), clienteA, 'findById devuelve cliente_id');
      assert.strictEqual(caso.cliente, nombreA, 'el texto es la copia del nombre');
    });

    test('create sin cliente_id deja NULL y conserva el texto; con un id inexistente se rechaza', async () => {
      const id = await CaseModel.create({ contador_id: contador.id, cliente: 'texto cualquiera', estado: 'Pendiente', prioridad: 'Media' });
      const caso = await CaseModel.findById(id);
      assert.strictEqual(caso.cliente_id, null);
      assert.strictEqual(caso.cliente, 'texto cualquiera');
      await assert.rejects(
        CaseModel.create({ contador_id: contador.id, cliente: 'x', cliente_id: 2000000000, estado: 'Pendiente', prioridad: 'Media' }),
        (error) => error.code === 'CLIENTE_INEXISTENTE'
      );
    });

    test('updatePatch: con cliente_id cambia ambos; con otro texto quita el vínculo; con el mismo texto lo conserva', async () => {
      const id = await CaseModel.create({ contador_id: contador.id, cliente: 'x', cliente_id: clienteA, estado: 'Pendiente', prioridad: 'Media' });

      await CaseModel.updatePatch(id, { observaciones: 'solo otra cosa' });
      assert.strictEqual(Number((await CaseModel.findById(id)).cliente_id), clienteA, 'sin tocar el cliente, no cambia');

      await CaseModel.updatePatch(id, { cliente: nombreA.toLowerCase() });
      assert.strictEqual(Number((await CaseModel.findById(id)).cliente_id), clienteA, 'el mismo texto (otras mayúsculas) conserva el vínculo');

      await CaseModel.updatePatch(id, { cliente: `ZZ TEST OTRO TEXTO ${SUFIJO}` });
      const sinVinculo = await CaseModel.findById(id);
      assert.strictEqual(sinVinculo.cliente_id, null, 'un texto distinto quita el vínculo');
      assert.strictEqual(sinVinculo.cliente, `ZZ TEST OTRO TEXTO ${SUFIJO}`);

      await CaseModel.updatePatch(id, { cliente_id: clienteB });
      const ligado = await CaseModel.findById(id);
      assert.strictEqual(Number(ligado.cliente_id), clienteB);
      assert.strictEqual(ligado.cliente, nombreB, 'el texto se copia del catálogo');
    });
  });

  describe('modelos de auditorías', () => {
    test('create con cliente_id guarda el id y copia el nombre; sin id queda NULL', async () => {
      const conId = await AuditoriaModel.create(datosAuditoria({ cliente_id: clienteA }), [], contador.id);
      const fila = await filaDe('auditorias', 'IdAuditoria', conId);
      assert.strictEqual(Number(fila.cliente_id), clienteA);
      assert.strictEqual(fila.Cliente, nombreA);

      const sinId = await AuditoriaModel.create(datosAuditoria({ cliente: 'texto cualquiera' }), [], contador.id);
      const otra = await filaDe('auditorias', 'IdAuditoria', sinId);
      assert.strictEqual(otra.cliente_id, null);
      assert.strictEqual(otra.Cliente, 'texto cualquiera');
    });

    test('update: mismo texto conserva el vínculo, otro texto lo quita y cliente_id lo cambia', async () => {
      const id = await AuditoriaModel.create(datosAuditoria({ cliente_id: clienteA }), [], contador.id);

      await AuditoriaModel.update(id, datosAuditoria({ cliente: nombreA.toLowerCase() }), null);
      assert.strictEqual(Number((await filaDe('auditorias', 'IdAuditoria', id)).cliente_id), clienteA, 'el mismo texto conserva el vínculo');

      await AuditoriaModel.update(id, datosAuditoria({ cliente: `ZZ TEST OTRO TEXTO ${SUFIJO}` }), null);
      assert.strictEqual((await filaDe('auditorias', 'IdAuditoria', id)).cliente_id, null, 'otro texto quita el vínculo');

      await AuditoriaModel.update(id, datosAuditoria({ cliente_id: clienteB }), null);
      const fila = await filaDe('auditorias', 'IdAuditoria', id);
      assert.strictEqual(Number(fila.cliente_id), clienteB);
      assert.strictEqual(fila.Cliente, nombreB);
    });
  });

  describe('cliente_id nulo explícito', () => {
    test('quita el vínculo sin tocar el texto en casos, auditorías y juntas', async () => {
      const consultante = { id: contador.id, rol: 'contador' };

      const caso = await CaseModel.create({ contador_id: contador.id, cliente: 'x', cliente_id: clienteA, estado: 'Pendiente', prioridad: 'Media' });
      await CaseModel.updatePatch(caso, { cliente_id: null });
      const filaCaso = await CaseModel.findById(caso);
      assert.strictEqual(filaCaso.cliente_id, null);
      assert.strictEqual(filaCaso.cliente, nombreA, 'el texto se queda como estaba');

      const auditoria = await AuditoriaModel.create(datosAuditoria({ cliente_id: clienteA }), [], contador.id);
      await AuditoriaModel.update(auditoria, datosAuditoria({ cliente: nombreA, cliente_id: null }), null);
      const filaAuditoria = await filaDe('auditorias', 'IdAuditoria', auditoria);
      assert.strictEqual(filaAuditoria.cliente_id, null);
      assert.strictEqual(filaAuditoria.Cliente, nombreA);

      const junta = await JuntaModel.crear(contador.id, consultante, datosJunta({ cliente_id: clienteA }));
      await JuntaModel.actualizar(junta.id, consultante, datosJunta({ cliente: nombreA, cliente_id: null }));
      const filaJunta = await filaDe('juntas', 'id', junta.id);
      assert.strictEqual(filaJunta.cliente_id, null);
      assert.strictEqual(filaJunta.cliente, nombreA);
    });
  });

  describe('modelo de juntas', () => {
    test('crear con cliente_id guarda el id y copia el nombre; sin id queda NULL', async () => {
      const consultante = { id: contador.id, rol: 'contador' };
      const creada = await JuntaModel.crear(contador.id, consultante, datosJunta({ cliente_id: clienteA }));
      const fila = await filaDe('juntas', 'id', creada.id);
      assert.strictEqual(Number(fila.cliente_id), clienteA);
      assert.strictEqual(fila.cliente, nombreA);

      const sinId = await JuntaModel.crear(contador.id, consultante, datosJunta());
      const otra = await filaDe('juntas', 'id', sinId.id);
      assert.strictEqual(otra.cliente_id, null);
      assert.strictEqual(otra.cliente, 'texto cualquiera');
      assert.strictEqual(creada.cliente_id, clienteA, 'desde la 63b-1 la vista completa de la junta devuelve cliente_id');
    });

    test('actualizar: mismo texto conserva el vínculo, otro texto lo quita y cliente_id lo cambia', async () => {
      const consultante = { id: contador.id, rol: 'contador' };
      const creada = await JuntaModel.crear(contador.id, consultante, datosJunta({ cliente_id: clienteA }));

      await JuntaModel.actualizar(creada.id, consultante, datosJunta({ cliente: nombreA.toLowerCase() }));
      assert.strictEqual(Number((await filaDe('juntas', 'id', creada.id)).cliente_id), clienteA, 'el mismo texto conserva el vínculo');

      await JuntaModel.actualizar(creada.id, consultante, datosJunta({ cliente: `ZZ TEST OTRO TEXTO ${SUFIJO}` }));
      assert.strictEqual((await filaDe('juntas', 'id', creada.id)).cliente_id, null, 'otro texto quita el vínculo');

      await JuntaModel.actualizar(creada.id, consultante, datosJunta({ cliente_id: clienteB }));
      const fila = await filaDe('juntas', 'id', creada.id);
      assert.strictEqual(Number(fila.cliente_id), clienteB);
      assert.strictEqual(fila.cliente, nombreB);
    });
  });
});
