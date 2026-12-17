const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearCasoDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const { asignarAuxiliar } = require('../src/models/AuxiliarModel');
const { cambiarResponsableDespacho } = require('../src/models/CaseModel');

/**
 * «Resumen del despacho» (rebanada 105): sección por excepción que solo recibe un contador. Con ella ve todo el
 * despacho en «Resumen del equipo» (cifras, detalle, casos), cambia la prioridad y pasa casos de cualquier persona,
 * y consulta las auditorías de todos sin poder editar las ajenas. Sin ella, el contador sigue limitado a su equipo.
 * Requiere MariaDB (delgrow_merge). Solo crea y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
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

const avisos = async (quien) =>
  Number((await query('SELECT COUNT(*) AS n FROM notificaciones WHERE usuario_id = ?', [cuentas[quien].id]))[0].n);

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
    otroAdministrador: 'administrador',
    apoyo: 'contador', // el contador de apoyo (Brenda)
    c1: 'contador',
    c2: 'contador',
    aux1: 'auxiliar',
    aux3: 'auxiliar',
    recepcionista: 'recepcionista',
    administrativo: 'administrativo',
    sistema: 'usuarios_de_sistema',
  };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  await asignarAuxiliar(cuentas.c1.id, cuentas.aux1.id);
  await asignarAuxiliar(cuentas.c2.id, cuentas.aux3.id);
  for (const quien of ['apoyo', 'c1', 'aux1', 'c2', 'aux3']) {
    casos[quien] = await crearCasoDePrueba(cuentas[quien].id);
  }
  // Los de los contadores son importantes; los de los auxiliares no (solo el detalle completo del auxiliar los trae).
  await query('UPDATE casos SET importante = 1 WHERE id IN (?, ?, ?)', [casos.apoyo, casos.c1, casos.c2]);
  await query('UPDATE casos SET importante = 0 WHERE id IN (?, ?)', [casos.aux1, casos.aux3]);
  auditorias.c1 = await crearAuditoria(cuentas.c1.id, 'zz_test_ aud de c1');
  auditorias.c2 = await crearAuditoria(cuentas.c2.id, 'zz_test_ aud de c2');
});

after(async () => {
  await restablecer();
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('quién puede recibir «resumen_despacho»', () => {
  test('el contador la recibe y se ve en su perfil', async () => {
    await restablecer();
    const r = await pedir('administrador', 'PUT', `/ajustes/usuarios/${cuentas.apoyo.id}/permisos`, {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'resumen_despacho', nivel: 'edicion' }] }],
    });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const perfil = await pedir('apoyo', 'GET', '/auth/perfil');
    assert.strictEqual(perfil.body.permisos.seguimiento.resumen_despacho, 'edicion');
    await restablecer();
  });

  for (const quien of ['aux1', 'recepcionista', 'administrativo', 'sistema', 'otroAdministrador']) {
    test(`PUT permisos a ${quien} responde 400 en tres partes y no guarda nada`, async () => {
      await restablecer();
      for (const nivel of ['lectura', 'edicion']) {
        const r = await pedir('administrador', 'PUT', `/ajustes/usuarios/${cuentas[quien].id}/permisos`, {
          modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'resumen_despacho', nivel }] }],
        });
        assert.strictEqual(r.statusCode, 400, JSON.stringify(r.body));
        assert.match(r.body.mensaje, /Resumen del despacho/);
      }
      const filas = await query("SELECT 1 FROM usuario_permisos WHERE usuario_id = ? AND seccion = 'resumen_despacho'", [
        cuentas[quien].id,
      ]);
      assert.strictEqual(filas.length, 0);
      await restablecer();
    });
  }

  test('si ya existía la excepción de un auxiliar, no abre nada del despacho', async () => {
    await restablecer();
    await fijar('aux1', 'resumen_despacho', 'edicion');
    const perfil = await pedir('aux1', 'GET', '/auth/perfil');
    assert.strictEqual(perfil.body.permisos.seguimiento.resumen_despacho, 'sin_acceso');
    assert.strictEqual((await pedir('aux1', 'GET', '/contadores/resumen')).statusCode, 403);
    await restablecer();
  });
});

describe('contador sin la excepción: todo igual que antes', () => {
  test('con «Resumen del equipo» solo ve su equipo, sus auditorías y no cambia prioridades ajenas', async () => {
    await restablecer();
    await fijar('c1', 'resumen_equipo', 'edicion');
    const lista = await pedir('c1', 'GET', '/contadores');
    assert.deepStrictEqual(
      lista.body.contadores.map((c) => c.id),
      [cuentas.c1.id],
    );
    assert.strictEqual((await pedir('c1', 'GET', `/contadores/${cuentas.c2.id}/casos`)).statusCode, 403);
    assert.strictEqual(
      (await pedir('c1', 'PATCH', `/casos/${casos.c2}/prioridad`, { prioridad: 'Alta' })).statusCode,
      403,
    );
    const eventos = (await pedir('c1', 'GET', '/auditorias/calendario')).body.eventos
      .filter((e) => e.evento.startsWith('zz_test_'))
      .map((e) => e.auditoria_id);
    assert.deepStrictEqual(eventos, [auditorias.c1]);
    const ids = (await pedir('c1', 'GET', '/auditorias')).body.auditorias.map((a) => a.id);
    assert.deepStrictEqual(ids, [auditorias.c1]);
    await restablecer();
  });

  test('sin «Resumen del equipo» ni del despacho no abre el resumen', async () => {
    await restablecer();
    assert.strictEqual((await pedir('apoyo', 'GET', '/contadores/resumen')).statusCode, 403);
    assert.strictEqual((await pedir('apoyo', 'GET', '/contadores')).statusCode, 403);
  });

  test('no pasa casos de otra persona (se trata como inexistente)', async () => {
    await restablecer();
    const r = await pedir('c1', 'PATCH', `/casos/${casos.c2}/responsable`, { responsable_id: cuentas.c1.id });
    assert.strictEqual(r.statusCode, 404);
  });
});

describe('contador con «Resumen del despacho» en edición: ve todo el despacho', () => {
  test('lista, cifras, importantes y detalle incluyen a todos', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'edicion');

    const lista = await pedir('apoyo', 'GET', '/contadores');
    assert.strictEqual(lista.statusCode, 200);
    const ids = lista.body.contadores.map((c) => c.id);
    for (const quien of ['apoyo', 'c1', 'c2']) assert.ok(ids.includes(cuentas[quien].id), quien);

    const resumen = await pedir('apoyo', 'GET', '/contadores/resumen');
    assert.strictEqual(resumen.statusCode, 200);
    const filas = resumen.body.por_contador.map((f) => f.contador_id);
    for (const quien of ['apoyo', 'c1', 'c2']) assert.ok(filas.includes(cuentas[quien].id), quien);

    const importantes = await pedir('apoyo', 'GET', '/contadores/casos-importantes');
    assert.strictEqual(importantes.statusCode, 200);
    const idsImportantes = importantes.body.casos.map((c) => c.id);
    for (const quien of ['apoyo', 'c1', 'c2']) assert.ok(idsImportantes.includes(casos[quien]), quien);

    for (const quien of ['c1', 'c2']) {
      assert.strictEqual((await pedir('apoyo', 'GET', `/contadores/${cuentas[quien].id}/conteos`)).statusCode, 200);
      const detalle = await pedir('apoyo', 'GET', `/contadores/${cuentas[quien].id}/casos`);
      assert.strictEqual(detalle.statusCode, 200);
      assert.ok(detalle.body.casos.some((c) => c.id === casos[quien]), quien);
    }
    // El detalle de un auxiliar ajeno trae todos sus casos, también los que no son importantes.
    const deAuxiliar = await pedir('apoyo', 'GET', `/contadores/${cuentas.aux3.id}/casos`);
    assert.strictEqual(deAuxiliar.statusCode, 200);
    assert.ok(deAuxiliar.body.casos.some((c) => c.id === casos.aux3));
    await restablecer();
  });

  test('con «lectura» ve el despacho pero no cambia prioridades ni pasa casos', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'lectura');
    assert.strictEqual((await pedir('apoyo', 'GET', `/contadores/${cuentas.c2.id}/casos`)).statusCode, 200);
    assert.strictEqual(
      (await pedir('apoyo', 'PATCH', `/casos/${casos.c2}/prioridad`, { prioridad: 'Alta' })).statusCode,
      403,
    );
    assert.strictEqual(
      (await pedir('apoyo', 'PATCH', `/casos/${casos.c2}/responsable`, { responsable_id: cuentas.apoyo.id })).statusCode,
      404,
    );
    await restablecer();
  });

  test('no asigna casos nuevos desde el directorio (eso sigue siendo del administrador)', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'edicion');
    const r = await pedir('apoyo', 'POST', `/contadores/${cuentas.c2.id}/casos`, {});
    assert.strictEqual(r.statusCode, 403);
    await restablecer();
  });

  test('cambia la prioridad de cualquier caso y avisa a su dueño', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'edicion');
    const antesC2 = await avisos('c2');
    const antesAux3 = await avisos('aux3');
    const deContador = await pedir('apoyo', 'PATCH', `/casos/${casos.c2}/prioridad`, { prioridad: 'Alta' });
    assert.strictEqual(deContador.statusCode, 200, JSON.stringify(deContador.body));
    const deAuxiliar = await pedir('apoyo', 'PATCH', `/casos/${casos.aux3}/prioridad`, { prioridad: 'Alta' });
    assert.strictEqual(deAuxiliar.statusCode, 200, JSON.stringify(deAuxiliar.body));
    assert.strictEqual(await avisos('c2'), antesC2 + 1);
    assert.strictEqual(await avisos('aux3'), antesAux3 + 1);
    await restablecer();
  });

  test('pasa un caso de cualquier persona a cualquier contador o auxiliar y avisa a quien recibe y a quien pierde', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'edicion');
    const antes = { aux3: await avisos('aux3'), aux1: await avisos('aux1'), c2: await avisos('c2'), apoyo: await avisos('apoyo') };

    // Del auxiliar de un equipo al auxiliar de otro equipo.
    const alAuxiliar = await pedir('apoyo', 'PATCH', `/casos/${casos.aux3}/responsable`, {
      responsable_id: cuentas.aux1.id,
    });
    assert.strictEqual(alAuxiliar.statusCode, 200, JSON.stringify(alAuxiliar.body));
    assert.strictEqual(alAuxiliar.body.caso.contador_id, cuentas.aux1.id);
    assert.strictEqual(await avisos('aux1'), antes.aux1 + 1);
    assert.strictEqual(await avisos('aux3'), antes.aux3 + 1);
    // Pasar el caso a un auxiliar no cambia a qué contador apoya.
    const apoyos = await query('SELECT contador_id FROM contador_auxiliar WHERE auxiliar_id = ?', [cuentas.aux1.id]);
    assert.deepStrictEqual(
      apoyos.map((a) => a.contador_id),
      [cuentas.c1.id],
    );

    // De un contador a otro contador.
    const aContador = await pedir('apoyo', 'PATCH', `/casos/${casos.c2}/responsable`, {
      responsable_id: cuentas.c1.id,
    });
    assert.strictEqual(aContador.statusCode, 200, JSON.stringify(aContador.body));
    assert.strictEqual(aContador.body.caso.contador_id, cuentas.c1.id);
    assert.strictEqual(await avisos('c2'), antes.c2 + 1);

    // A sí mismo: no se avisa a sí mismo.
    const aMi = await pedir('apoyo', 'PATCH', `/casos/${casos.c1}/responsable`, { responsable_id: cuentas.apoyo.id });
    assert.strictEqual(aMi.statusCode, 200, JSON.stringify(aMi.body));
    assert.strictEqual(await avisos('apoyo'), antes.apoyo);
    await restablecer();
  });

  test('rechaza un responsable que no es contador ni auxiliar y el que ya lleva el caso', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'edicion');
    const aRecepcionista = await pedir('apoyo', 'PATCH', `/casos/${casos.apoyo}/responsable`, {
      responsable_id: cuentas.recepcionista.id,
    });
    assert.strictEqual(aRecepcionista.statusCode, 400);
    assert.ok(aRecepcionista.body.mensaje);
    const aElMismo = await pedir('apoyo', 'PATCH', `/casos/${casos.apoyo}/responsable`, {
      responsable_id: cuentas.apoyo.id,
    });
    assert.strictEqual(aElMismo.statusCode, 400);
    const inexistente = await pedir('apoyo', 'PATCH', '/casos/999999999/responsable', { responsable_id: cuentas.c1.id });
    assert.strictEqual(inexistente.statusCode, 404);
    await restablecer();
  });

  test('el UPDATE es condicional: si el dueño cambió desde la lectura no cambia nada', async () => {
    const id = await crearCasoDePrueba(cuentas.c1.id);
    assert.strictEqual(await cambiarResponsableDespacho(id, { anteriorId: cuentas.c2.id, nuevoId: cuentas.apoyo.id }), false);
    assert.strictEqual(
      await cambiarResponsableDespacho(id, { anteriorId: cuentas.c1.id, nuevoId: cuentas.recepcionista.id }),
      false,
    );
    assert.strictEqual(await cambiarResponsableDespacho(id, { anteriorId: cuentas.c1.id, nuevoId: cuentas.apoyo.id }), true);
    const [fila] = await query('SELECT contador_id FROM casos WHERE id = ?', [id]);
    assert.strictEqual(Number(fila.contador_id), cuentas.apoyo.id);
  });

  test('conserva «Mi resumen» y «Mi trabajo» como contador', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'edicion');
    const perfil = await pedir('apoyo', 'GET', '/auth/perfil');
    assert.strictEqual(perfil.body.permisos.seguimiento.mi_resumen, 'edicion');
    assert.strictEqual(perfil.body.permisos.seguimiento.mi_trabajo, 'edicion');
    assert.strictEqual((await pedir('apoyo', 'GET', '/casos/mis-casos')).statusCode, 200);
    await restablecer();
  });
});

describe('contador con «Resumen del despacho»: auditorías de todos en solo lectura', () => {
  test('el listado, el calendario y la ficha traen las de todos', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'edicion');
    const lista = await pedir('apoyo', 'GET', '/auditorias');
    assert.strictEqual(lista.statusCode, 200);
    const ids = lista.body.auditorias.map((a) => a.id);
    assert.ok(ids.includes(auditorias.c1) && ids.includes(auditorias.c2));

    const calendario = (await pedir('apoyo', 'GET', '/auditorias/calendario')).body.eventos
      .filter((e) => e.evento.startsWith('zz_test_'))
      .map((e) => e.auditoria_id);
    assert.deepStrictEqual(calendario.sort(), [auditorias.c1, auditorias.c2].sort());

    const ficha = await pedir('apoyo', 'GET', `/auditorias/${auditorias.c2}`);
    assert.strictEqual(ficha.statusCode, 200);
    await restablecer();
  });

  test('no edita ni escribe en las ajenas', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'edicion');
    const editar = await pedir('apoyo', 'PATCH', `/auditorias/${auditorias.c2}`, { estado: 'Completado' });
    assert.strictEqual(editar.statusCode, 403);
    const evento = await pedir('apoyo', 'POST', `/auditorias/${auditorias.c2}/eventos`, {});
    assert.strictEqual(evento.statusCode, 403);
    const mensaje = await pedir('apoyo', 'POST', `/auditorias/${auditorias.c2}/mensajes`, { texto: 'zz_test_ hola' });
    assert.strictEqual(mensaje.statusCode, 403);
    const [fila] = await query('SELECT Estado FROM auditorias WHERE IdAuditoria = ?', [auditorias.c2]);
    assert.strictEqual(fila.Estado, 'En Proceso');
    await restablecer();
  });
});

describe('modo despacho completo (?despacho=true): todas las cuentas y todos sus casos', () => {
  test('la lista trae contadores y auxiliares; sin la bandera, solo contadores', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'lectura');
    const completa = await pedir('apoyo', 'GET', '/contadores?despacho=true');
    assert.strictEqual(completa.statusCode, 200);
    const porId = new Map(completa.body.contadores.map((c) => [c.id, c]));
    for (const quien of ['apoyo', 'c1', 'c2']) assert.ok(porId.has(cuentas[quien].id), quien);
    for (const quien of ['aux1', 'aux3']) assert.strictEqual(porId.get(cuentas[quien].id)?.rol, 'auxiliar', quien);
    const sinBandera = await pedir('apoyo', 'GET', '/contadores');
    assert.ok(!sinBandera.body.contadores.some((c) => c.id === cuentas.aux1.id));
    await restablecer();
  });

  // Cuentas y casos propios de este bloque: las pruebas de arriba pasan casos de unas cuentas a otras.
  let dc;
  let da;
  let casoC;
  let casoA;
  before(async () => {
    dc = await crearUsuarioDePrueba('contador');
    da = await crearUsuarioDePrueba('auxiliar');
    await asignarAuxiliar(dc.id, da.id);
    casoC = await crearCasoDePrueba(dc.id); // no importante
    casoA = await crearCasoDePrueba(da.id);
    await query('UPDATE casos SET importante = 1 WHERE id = ?', [casoA]); // escalado: no se suma a su contador
  });
  const resumenDe = async () => (await pedir('apoyo', 'GET', '/contadores/resumen?despacho=true')).body;
  const fila = (cuerpo, cuenta) => cuerpo.por_contador.find((f) => f.contador_id === cuenta.id);

  test('cada cuenta cuenta solo sus casos, sin importar si son importantes, y el auxiliar es una fila', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'lectura');
    const resumen = await resumenDe();
    assert.strictEqual(fila(resumen, da).abiertos, 1);
    assert.strictEqual(fila(resumen, dc).abiertos, 1);
    await restablecer();
  });

  test('conteos y casos: el auxiliar se consulta y trae solo lo suyo; sin la bandera su conteo da 404', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'lectura');
    const conteos = await pedir('apoyo', 'GET', `/contadores/${da.id}/conteos?despacho=true`);
    assert.strictEqual(conteos.statusCode, 200);
    assert.strictEqual(conteos.body.pendiente, 1);
    assert.strictEqual((await pedir('apoyo', 'GET', `/contadores/${da.id}/conteos`)).statusCode, 404);
    const deContador = await pedir('apoyo', 'GET', `/contadores/${dc.id}/casos?despacho=true`);
    assert.deepStrictEqual(
      deContador.body.casos.map((c) => c.id),
      [casoC],
    );
    await restablecer();
  });

  test('la bandera no cambia nada para quien no tiene el despacho ni para el administrador', async () => {
    await restablecer();
    await fijar('c1', 'resumen_equipo', 'lectura');
    const delContador = await pedir('c1', 'GET', '/contadores?despacho=true');
    assert.deepStrictEqual(
      delContador.body.contadores.map((c) => c.id),
      [cuentas.c1.id],
    );
    const delAdmin = await pedir('administrador', 'GET', '/contadores?despacho=true');
    assert.ok(!delAdmin.body.contadores.some((c) => c.id === cuentas.aux1.id));
    await restablecer();
  });
});

describe('bitácora y chat de auditorías ajenas: solo lectura para el despacho', () => {
  test('con el despacho se leen; sin él siguen en 403', async () => {
    await restablecer();
    await fijar('apoyo', 'resumen_despacho', 'lectura');
    assert.strictEqual((await pedir('apoyo', 'GET', `/auditorias/${auditorias.c2}/eventos`)).statusCode, 200);
    assert.strictEqual((await pedir('apoyo', 'GET', `/auditorias/${auditorias.c2}/mensajes`)).statusCode, 200);
    assert.strictEqual((await pedir('apoyo', 'POST', `/auditorias/${auditorias.c2}/mensajes`, { texto: 'zz_test_' })).statusCode, 403);
    await restablecer();
    assert.strictEqual((await pedir('apoyo', 'GET', `/auditorias/${auditorias.c2}/eventos`)).statusCode, 403);
    assert.strictEqual((await pedir('apoyo', 'GET', `/auditorias/${auditorias.c2}/mensajes`)).statusCode, 403);
  });
});

describe('el administrador no cambia', () => {
  test('ve todo el despacho y cambia prioridades como siempre', async () => {
    await restablecer();
    const ids = (await pedir('administrador', 'GET', '/contadores')).body.contadores.map((c) => c.id);
    for (const quien of ['apoyo', 'c1', 'c2']) assert.ok(ids.includes(cuentas[quien].id), quien);
    assert.strictEqual(
      (await pedir('administrador', 'PATCH', `/casos/${casos.apoyo}/prioridad`, { prioridad: 'Media' })).statusCode,
      200,
    );
  });
});
