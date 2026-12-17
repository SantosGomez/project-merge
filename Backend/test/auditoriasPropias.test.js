const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');

/**
 * `GET /auditorias?propias=true` (rebanada 106): devuelve solo donde la cuenta está asignada, aunque sea administrador
 * o tenga «Resumen del despacho». Sin el parámetro nada cambia y el parámetro nunca amplía el alcance.
 * Requiere MariaDB (delgrow_merge). Solo crea y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
const auditorias = {};

const pedir = (quien, ruta) => peticion(servidor.puerto, 'GET', ruta, undefined, tokens[quien]);
const idsDe = async (quien, ruta) => (await pedir(quien, ruta)).body.auditorias.map((a) => a.id).filter((id) => Object.values(auditorias).includes(id));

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
  return id;
}

async function fijarDespacho(quien) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'resumen_despacho', 'edicion')
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id],
  );
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  for (const [quien, rol] of Object.entries({ administrador: 'administrador', apoyo: 'contador', otro: 'contador', sinDespacho: 'contador' })) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  auditorias.apoyo = await crearAuditoria(cuentas.apoyo.id, 'zz_test_ aud de apoyo');
  auditorias.otro = await crearAuditoria(cuentas.otro.id, 'zz_test_ aud de otro');
  auditorias.sinDespacho = await crearAuditoria(cuentas.sinDespacho.id, 'zz_test_ aud de sin despacho');
  await fijarDespacho('apoyo');
});

after(async () => {
  await query('DELETE FROM usuario_permisos WHERE usuario_id = ?', [cuentas.apoyo.id]);
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('GET /auditorias?propias=true', () => {
  test('el contador con «Resumen del despacho»: sin el parámetro trae todas; con él, solo las suyas', async () => {
    assert.deepStrictEqual((await idsDe('apoyo', '/auditorias')).sort(), Object.values(auditorias).sort());
    assert.deepStrictEqual(await idsDe('apoyo', '/auditorias?propias=true'), [auditorias.apoyo]);
  });

  test('otro valor del parámetro no restringe', async () => {
    assert.deepStrictEqual((await idsDe('apoyo', '/auditorias?propias=false')).sort(), Object.values(auditorias).sort());
  });

  test('el contador sin la excepción recibe lo mismo con y sin el parámetro', async () => {
    assert.deepStrictEqual(await idsDe('sinDespacho', '/auditorias'), [auditorias.sinDespacho]);
    assert.deepStrictEqual(await idsDe('sinDespacho', '/auditorias?propias=true'), [auditorias.sinDespacho]);
  });

  test('el administrador con el parámetro recibe solo las suyas (ninguna si no tiene)', async () => {
    assert.deepStrictEqual((await idsDe('administrador', '/auditorias')).sort(), Object.values(auditorias).sort());
    assert.deepStrictEqual(await idsDe('administrador', '/auditorias?propias=true'), []);
  });
});
