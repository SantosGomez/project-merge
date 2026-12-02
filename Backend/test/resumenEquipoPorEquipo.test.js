const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearClienteDePrueba,
  crearCasoDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const { asignarAuxiliar, equipoDe } = require('../src/models/AuxiliarModel');

/**
 * «Resumen del equipo» por equipo (rebanada 65e). Solo el administrador ve todo el despacho:
 * - contador con la sección: casos de su equipo (él y sus auxiliares) y solo sus auditorías;
 * - auxiliar con la sección: casos de su equipo (su contador y los demás auxiliares) y ninguna auditoría;
 * - recepcionista y sistemas no pueden recibirla (400 al guardar; si existiera, nivel efectivo sin_acceso).
 * Requiere MariaDB (delgrow_merge). Solo crea y borra datos `zz_test_`.
 */

const VENCE = '2027-02-26';
let servidor;
const cuentas = {};
const tokens = {};
let c1; // contador con auxiliares a1 y a2
let c2; // otro contador con el auxiliar a3
const casos = {};
const auditorias = {};

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

async function fijar(quien, seccion, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', ?, ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, seccion, nivel],
  );
}

async function restablecer() {
  const ids = Object.values(cuentas).map((c) => c.id);
  await query(
    `DELETE FROM usuario_permisos WHERE modulo = 'seguimiento' AND usuario_id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
}

async function casoImportante(duenoId) {
  const id = await crearCasoDePrueba(duenoId);
  await query('UPDATE casos SET importante = 1 WHERE id = ?', [id]);
  return id;
}

async function crearAuditoria(contadorId, cliente) {
  const r = await query(
    `INSERT INTO auditorias (Cliente, No_Expediente, Dependencia, TipoAud, Estatal, FechaPeriodo_inicio,
       FechaPeriodo_final, Estado, FechaInicio, FechaVencimiento, CreadoPor, CreadoEn, ActualizadoEn)
     VALUES (?, 'zz_test_EXP/1', 'SAT', 'Revisión de Gabinete', 0, '2023-01-01', '2023-12-31', 'En Proceso', '2099-01-01',
       '2099-12-31', ?, NOW(), NOW())`,
    [cliente, cuentas.administrador.id],
  );
  const id = Number(r.insertId);
  await query('INSERT INTO aud_conta (IdAuditoria, IdContador, AsignadoEn) VALUES (?, ?, NOW())', [id, contadorId]);
  await query(
    `INSERT INTO auditoria_dtl (AudHdr_Id, Contador_id, Evento, Fecha, FechaLimite, Fase_Id, Estado, CreadoEn)
     VALUES (?, ?, ?, '2099-01-05', '2099-03-10', 2, 'Pendiente', NOW())`,
    [id, cuentas.administrador.id, `zz_test_ evento de ${cliente}`],
  );
  return id;
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  const roles = {
    administrador: 'administrador',
    contador: 'contador',
    contador2: 'contador',
    aux1: 'auxiliar',
    aux2: 'auxiliar',
    aux3: 'auxiliar',
    recepcionista: 'recepcionista',
    sistema: 'usuarios_de_sistema',
    solo: 'contador',
    huerfano: 'auxiliar',
  };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  c1 = cuentas.contador;
  c2 = cuentas.contador2;
  await asignarAuxiliar(c1.id, cuentas.aux1.id);
  await asignarAuxiliar(c1.id, cuentas.aux2.id);
  await asignarAuxiliar(c2.id, cuentas.aux3.id);
  casos.c1 = await casoImportante(c1.id);
  casos.a1 = await casoImportante(cuentas.aux1.id);
  casos.a2 = await casoImportante(cuentas.aux2.id);
  casos.c2 = await casoImportante(c2.id);
  casos.a3 = await casoImportante(cuentas.aux3.id);
  auditorias.c1 = await crearAuditoria(c1.id, 'zz_test_ aud de c1');
  auditorias.c2 = await crearAuditoria(c2.id, 'zz_test_ aud de c2');
});

after(async () => {
  await restablecer();
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

const idsDeCasos = (lista) => lista.map((c) => c.id);

describe('contador con «Resumen del equipo»: solo su equipo', () => {
  test('lista, cifras, importantes y detalle se limitan a su equipo', async () => {
    await restablecer();
    await fijar('contador', 'resumen_equipo', 'lectura');

    const lista = await pedir('contador', 'GET', '/contadores');
    assert.strictEqual(lista.statusCode, 200);
    assert.deepStrictEqual(
      lista.body.contadores.map((c) => c.id),
      [c1.id],
    );

    const resumen = await pedir('contador', 'GET', '/contadores/resumen');
    assert.strictEqual(resumen.statusCode, 200);
    assert.deepStrictEqual(
      resumen.body.por_contador.map((f) => f.contador_id),
      [c1.id],
    );
    // Cifras de su equipo: su caso y los dos escalados de sus auxiliares (los del otro equipo no suman).
    assert.strictEqual(resumen.body.equipo.abiertos, 3);

    const importantes = await pedir('contador', 'GET', '/contadores/casos-importantes');
    assert.strictEqual(importantes.statusCode, 200);
    const ids = idsDeCasos(importantes.body.casos);
    for (const propio of [casos.c1, casos.a1, casos.a2]) assert.ok(ids.includes(propio), `incluye ${propio}`);
    for (const ajeno of [casos.c2, casos.a3]) assert.ok(!ids.includes(ajeno), `no incluye ${ajeno}`);

    assert.strictEqual((await pedir('contador', 'GET', `/contadores/${c1.id}/conteos`)).statusCode, 200);
    assert.strictEqual((await pedir('contador', 'GET', `/contadores/${c1.id}/casos`)).statusCode, 200);
    assert.strictEqual((await pedir('contador', 'GET', `/contadores/${cuentas.aux1.id}/casos`)).statusCode, 200);
    const ajeno = await pedir('contador', 'GET', `/contadores/${c2.id}/conteos`);
    assert.strictEqual(ajeno.statusCode, 403);
    assert.ok(ajeno.body.mensaje);
    assert.strictEqual((await pedir('contador', 'GET', `/contadores/${c2.id}/casos`)).statusCode, 403);
    assert.strictEqual((await pedir('contador', 'GET', `/contadores/${cuentas.aux3.id}/casos`)).statusCode, 403);
    await restablecer();
  });

  test('en «Requiere atención» solo salen las entregas de sus auditorías', async () => {
    await restablecer();
    await fijar('contador', 'resumen_equipo', 'lectura');
    const r = await pedir('contador', 'GET', '/auditorias/calendario');
    assert.strictEqual(r.statusCode, 200);
    const propias = r.body.eventos.filter((e) => e.evento.startsWith('zz_test_'));
    assert.deepStrictEqual(
      propias.map((e) => e.auditoria_id),
      [auditorias.c1],
    );
    await restablecer();
  });

  test('con edición cambia prioridades solo de su equipo y asigna solo a sí mismo', async () => {
    await restablecer();
    await fijar('contador', 'resumen_equipo', 'edicion');
    const deAux = await pedir('contador', 'PATCH', `/casos/${casos.a1}/prioridad`, { prioridad: 'Alta' });
    assert.strictEqual(deAux.statusCode, 200, JSON.stringify(deAux.body));
    const propio = await pedir('contador', 'PATCH', `/casos/${casos.c1}/prioridad`, { prioridad: 'Alta' });
    assert.strictEqual(propio.statusCode, 200, JSON.stringify(propio.body));
    const ajeno = await pedir('contador', 'PATCH', `/casos/${casos.c2}/prioridad`, { prioridad: 'Alta' });
    assert.strictEqual(ajeno.statusCode, 403);
    const ajenoDeAux = await pedir('contador', 'PATCH', `/casos/${casos.a3}/prioridad`, { prioridad: 'Alta' });
    assert.strictEqual(ajenoDeAux.statusCode, 403);

    const cliente = await crearClienteDePrueba(c1.id);
    const cuerpo = { cliente_id: cliente.id, prioridad: 'Media', fecha_vencimiento: VENCE };
    const aMi = await pedir('contador', 'POST', `/contadores/${c1.id}/casos`, cuerpo);
    assert.strictEqual(aMi.statusCode, 201, JSON.stringify(aMi.body));
    const aOtro = await pedir('contador', 'POST', `/contadores/${c2.id}/casos`, cuerpo);
    assert.strictEqual(aOtro.statusCode, 403);
    const aAuxAjeno = await pedir('contador', 'POST', `/contadores/${cuentas.aux3.id}/casos`, cuerpo);
    assert.strictEqual(aAuxAjeno.statusCode, 403);
    await restablecer();
  });

  test('un cambio o una asignación propios no se avisan a sí mismo', async () => {
    await restablecer();
    await fijar('contador', 'resumen_equipo', 'edicion');
    const antes = await query('SELECT COUNT(*) AS n FROM notificaciones WHERE usuario_id = ?', [c1.id]);
    const cliente = await crearClienteDePrueba(c1.id);
    await pedir('contador', 'PATCH', `/casos/${casos.c1}/prioridad`, { prioridad: 'Baja' });
    await pedir('contador', 'POST', `/contadores/${c1.id}/casos`, {
      cliente_id: cliente.id,
      prioridad: 'Media',
      fecha_vencimiento: VENCE,
    });
    const despues = await query('SELECT COUNT(*) AS n FROM notificaciones WHERE usuario_id = ?', [c1.id]);
    assert.strictEqual(Number(despues[0].n), Number(antes[0].n));
    // Al auxiliar de su equipo sí se le avisa.
    const avisosAux = await query('SELECT COUNT(*) AS n FROM notificaciones WHERE usuario_id = ?', [cuentas.aux1.id]);
    await pedir('contador', 'PATCH', `/casos/${casos.a1}/prioridad`, { prioridad: 'Baja' });
    const avisosAux2 = await query('SELECT COUNT(*) AS n FROM notificaciones WHERE usuario_id = ?', [cuentas.aux1.id]);
    assert.strictEqual(Number(avisosAux2[0].n), Number(avisosAux[0].n) + 1);
    await restablecer();
  });
});

describe('auxiliar con «Resumen del equipo»: su equipo y ninguna auditoría', () => {
  test('ve a su contador y los casos de sus compañeros; no los del otro equipo', async () => {
    await restablecer();
    await fijar('aux1', 'resumen_equipo', 'lectura');
    const lista = await pedir('aux1', 'GET', '/contadores');
    assert.strictEqual(lista.statusCode, 200);
    assert.deepStrictEqual(
      lista.body.contadores.map((c) => c.id),
      [c1.id],
    );
    const resumen = await pedir('aux1', 'GET', '/contadores/resumen');
    assert.deepStrictEqual(
      resumen.body.por_contador.map((f) => f.contador_id),
      [c1.id],
    );
    const importantes = idsDeCasos((await pedir('aux1', 'GET', '/contadores/casos-importantes')).body.casos);
    for (const propio of [casos.c1, casos.a1, casos.a2]) assert.ok(importantes.includes(propio));
    for (const ajeno of [casos.c2, casos.a3]) assert.ok(!importantes.includes(ajeno));
    assert.strictEqual((await pedir('aux1', 'GET', `/contadores/${cuentas.aux2.id}/casos`)).statusCode, 200);
    assert.strictEqual((await pedir('aux1', 'GET', `/contadores/${c2.id}/conteos`)).statusCode, 403);
    await restablecer();
  });

  test('ninguna auditoría en «Requiere atención»', async () => {
    await restablecer();
    await fijar('aux1', 'resumen_equipo', 'lectura');
    const r = await pedir('aux1', 'GET', '/auditorias/calendario');
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(r.body.eventos, []);
    await restablecer();
  });

  test('aunque tenga edición no cambia prioridades ni asigna casos', async () => {
    await restablecer();
    await fijar('aux1', 'resumen_equipo', 'edicion');
    const prioridad = await pedir('aux1', 'PATCH', `/casos/${casos.a1}/prioridad`, { prioridad: 'Alta' });
    assert.strictEqual(prioridad.statusCode, 403);
    const asignar = await pedir('aux1', 'POST', `/contadores/${c1.id}/casos`, {});
    assert.strictEqual(asignar.statusCode, 403);
    await restablecer();
  });
});

describe('recepcionista y sistemas no pueden recibir «Resumen del equipo»', () => {
  for (const quien of ['recepcionista', 'sistema']) {
    test(`PUT permisos a ${quien} responde 400 en tres partes`, async () => {
      await restablecer();
      for (const nivel of ['lectura', 'edicion']) {
        const r = await pedir('administrador', 'PUT', `/ajustes/usuarios/${cuentas[quien].id}/permisos`, {
          modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'resumen_equipo', nivel }] }],
        });
        assert.strictEqual(r.statusCode, 400, JSON.stringify(r.body));
        assert.match(r.body.mensaje, /Resumen del equipo/);
      }
      const filas = await query(
        "SELECT 1 FROM usuario_permisos WHERE usuario_id = ? AND seccion = 'resumen_equipo'",
        [cuentas[quien].id],
      );
      assert.strictEqual(filas.length, 0);
      await restablecer();
    });

    test(`si ya existía la excepción de ${quien}, su nivel efectivo es sin_acceso y la API responde 403`, async () => {
      await restablecer();
      await fijar(quien, 'resumen_equipo', 'edicion');
      const detalle = await pedir('administrador', 'GET', `/ajustes/usuarios/${cuentas[quien].id}/permisos`);
      const seguimiento = detalle.body.modulos.find((m) => m.modulo === 'seguimiento');
      const seccion = seguimiento.secciones.find((s) => s.seccion === 'resumen_equipo');
      assert.strictEqual(seccion.nivel, 'sin_acceso');
      assert.strictEqual(seccion.personalizado, false);
      assert.strictEqual((await pedir(quien, 'GET', '/contadores/resumen')).statusCode, 403);
      await restablecer();
    });
  }

  test('contador y auxiliar sí la reciben', async () => {
    await restablecer();
    for (const quien of ['contador', 'aux1']) {
      const r = await pedir('administrador', 'PUT', `/ajustes/usuarios/${cuentas[quien].id}/permisos`, {
        modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'resumen_equipo', nivel: 'lectura' }] }],
      });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    }
    await restablecer();
  });
});

describe('el administrador no cambia', () => {
  test('ve todo el despacho y asigna a cualquier contador', async () => {
    await restablecer();
    const lista = await pedir('administrador', 'GET', '/contadores');
    const ids = lista.body.contadores.map((c) => c.id);
    assert.ok(ids.includes(c1.id) && ids.includes(c2.id));
    const importantes = idsDeCasos((await pedir('administrador', 'GET', '/contadores/casos-importantes')).body.casos);
    for (const id of Object.values(casos)) assert.ok(importantes.includes(id));
    const eventos = (await pedir('administrador', 'GET', '/auditorias/calendario')).body.eventos
      .filter((e) => e.evento.startsWith('zz_test_'))
      .map((e) => e.auditoria_id);
    assert.deepStrictEqual(eventos.sort(), [auditorias.c1, auditorias.c2].sort());
    assert.strictEqual(
      (await pedir('administrador', 'PATCH', `/casos/${casos.c2}/prioridad`, { prioridad: 'Alta' })).statusCode,
      200,
    );
    const cliente = await crearClienteDePrueba(c2.id);
    const alta = await pedir('administrador', 'POST', `/contadores/${c2.id}/casos`, {
      cliente_id: cliente.id,
      prioridad: 'Media',
      fecha_vencimiento: VENCE,
    });
    assert.strictEqual(alta.statusCode, 201, JSON.stringify(alta.body));
  });
});

describe('equipo de cuentas sin equipo', () => {
  test('equipoDe: contador sin auxiliares es solo él; auxiliar sin contador, solo sí mismo y sin contadores', async () => {
    assert.deepStrictEqual(await equipoDe({ id: cuentas.solo.id, rol: 'contador' }), {
      contadores: [cuentas.solo.id],
      miembros: [cuentas.solo.id],
    });
    assert.deepStrictEqual(await equipoDe({ id: cuentas.huerfano.id, rol: 'auxiliar' }), {
      contadores: [],
      miembros: [cuentas.huerfano.id],
    });
    assert.deepStrictEqual(await equipoDe({ id: cuentas.recepcionista.id, rol: 'recepcionista' }), {
      contadores: [],
      miembros: [],
    });
  });

  test('un auxiliar sin contador con la sección ve el resumen vacío', async () => {
    await restablecer();
    await fijar('huerfano', 'resumen_equipo', 'lectura');
    assert.deepStrictEqual((await pedir('huerfano', 'GET', '/contadores')).body.contadores, []);
    assert.deepStrictEqual((await pedir('huerfano', 'GET', '/contadores/resumen')).body.por_contador, []);
    assert.deepStrictEqual((await pedir('huerfano', 'GET', '/contadores/casos-importantes')).body.casos, []);
    await restablecer();
  });
});
