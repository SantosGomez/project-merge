const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const { CATALOGO, nivelPorOmision, seccionesDe } = require('../src/config/permisos');

/**
 * Permisos por sección (rebanada 65a): tabla `usuario_permisos`, API GET/PUT /ajustes/usuarios/:id/permisos
 * y `permisos` en login y perfil. Sin cambios de comportamiento: sin excepciones, el nivel efectivo
 * es el del rol. Requiere MariaDB. Solo crea y borra datos `zz_test_`.
 */

let servidor;
const tokens = {};
const cuentas = {};

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const permisosDe = (id) => `/ajustes/usuarios/${id}/permisos`;

async function ponerModuloDocumentos(usuarioId, rol) {
  await query(
    "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'documentos', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
    [usuarioId, rol],
  );
}

/** Aplana la respuesta del GET a { modulo: { rol, secciones: { seccion: detalle } } }. */
function aplanar(cuerpo) {
  const salida = {};
  for (const m of cuerpo.modulos) {
    salida[m.modulo] = { rol: m.rol, secciones: {} };
    for (const s of m.secciones) salida[m.modulo].secciones[s.seccion] = s;
  }
  return salida;
}

async function filasDePermisos(usuarioId) {
  return query('SELECT modulo, seccion, nivel, actualizado_por FROM usuario_permisos WHERE usuario_id = ?', [
    usuarioId,
  ]);
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  for (const rol of ['administrador', 'usuarios_de_sistema', 'contador', 'auxiliar', 'recepcionista']) {
    cuentas[rol] = await crearUsuarioDePrueba(rol);
    tokens[rol] = await iniciarSesion(servidor.puerto, cuentas[rol].correo, cuentas[rol].password);
  }
  // Una segunda cuenta de contador que servirá de blanco de los cambios.
  cuentas.objetivo = await crearUsuarioDePrueba('contador');
  // Cuenta aparte para las pruebas de Monitoreo SAT: así no alteran las filas de las demás.
  cuentas.sat = await crearUsuarioDePrueba('contador');
  // Cuenta aparte para las pruebas de Recursos Humanos (139).
  cuentas.rh = await crearUsuarioDePrueba('auxiliar');
});

after(async () => {
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('GET /ajustes/usuarios/:id/permisos', () => {
  test('sin excepciones, cada rol de Seguimiento recibe exactamente los niveles de la tabla por omisión', async () => {
    for (const rol of CATALOGO.seguimiento.roles) {
      const cuenta = cuentas[rol] || (await crearUsuarioDePrueba(rol));
      const r = await pedir('administrador', 'GET', permisosDe(cuenta.id));
      assert.strictEqual(r.statusCode, 200, rol);
      const seg = aplanar(r.body).seguimiento;
      assert.strictEqual(seg.rol, rol);
      for (const seccion of seccionesDe('seguimiento')) {
        const esperado = nivelPorOmision('seguimiento', rol, seccion);
        assert.deepStrictEqual(
          {
            nivel: seg.secciones[seccion].nivel,
            del: seg.secciones[seccion].nivelDelRol,
            p: seg.secciones[seccion].personalizado,
          },
          { nivel: esperado, del: esperado, p: false },
          `${rol} / ${seccion}`,
        );
      }
    }
  });

  test('sin excepciones, cada rol de Documentos recibe los niveles de la tabla por omisión', async () => {
    const cuenta = await crearUsuarioDePrueba('recepcionista');
    for (const rol of CATALOGO.documentos.roles) {
      await ponerModuloDocumentos(cuenta.id, rol);
      const r = await pedir('administrador', 'GET', permisosDe(cuenta.id));
      const doc = aplanar(r.body).documentos;
      assert.strictEqual(doc.rol, rol);
      for (const seccion of seccionesDe('documentos')) {
        const esperado = nivelPorOmision('documentos', rol, seccion);
        assert.strictEqual(doc.secciones[seccion].nivel, esperado, `${rol} / ${seccion}`);
        assert.strictEqual(doc.secciones[seccion].personalizado, false);
      }
    }
  });

  test('el administrador tiene Documentos por su rol aunque no esté en la tabla', async () => {
    const doc = aplanar((await pedir('administrador', 'GET', permisosDe(cuentas.administrador.id))).body).documentos;
    assert.strictEqual(doc.rol, 'administrador');
    assert.strictEqual(doc.secciones.recepcion.nivel, 'edicion');
    assert.strictEqual(doc.secciones.clientes.nivel, 'lectura');
  });

  test('sin el módulo de Documentos, todas sus secciones están en sin_acceso', async () => {
    const doc = aplanar((await pedir('administrador', 'GET', permisosDe(cuentas.objetivo.id))).body).documentos;
    assert.strictEqual(doc.rol, null);
    for (const seccion of seccionesDe('documentos')) {
      assert.strictEqual(doc.secciones[seccion].nivel, 'sin_acceso');
    }
  });

  test('404 si la cuenta no existe', async () => {
    const r = await pedir('administrador', 'GET', permisosDe(99999999));
    assert.strictEqual(r.statusCode, 404);
    assert.match(r.body.mensaje, /sobre/);
  });

  test('sistemas también puede consultar', async () => {
    const r = await pedir('usuarios_de_sistema', 'GET', permisosDe(cuentas.objetivo.id));
    assert.strictEqual(r.statusCode, 200);
  });

  test('contador, auxiliar y recepcionista reciben 403', async () => {
    for (const quien of ['contador', 'auxiliar', 'recepcionista']) {
      const r = await pedir(quien, 'GET', permisosDe(cuentas.objetivo.id));
      assert.strictEqual(r.statusCode, 403, quien);
    }
  });
});

describe('Monitoreo SAT: acceso por cuenta (105)', () => {
  test('una cuenta sin la fila del módulo lo ve apagado, con el nivel de su rol para poder encenderlo', async () => {
    const sat = aplanar((await pedir('administrador', 'GET', permisosDe(cuentas.sat.id))).body).sat;
    assert.strictEqual(sat.rol, 'contador');
    assert.deepStrictEqual(
      { nivel: sat.secciones.monitoreo.nivel, del: sat.secciones.monitoreo.nivelDelRol },
      { nivel: 'sin_acceso', del: 'lectura' },
    );
  });

  test('encender el módulo crea su fila con el rol general y apagarlo deja la sección sin acceso', async () => {
    const id = cuentas.sat.id;
    const enciende = await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [{ modulo: 'sat', secciones: [{ seccion: 'monitoreo', nivel: 'lectura' }] }],
    });
    assert.strictEqual(enciende.statusCode, 200);
    const filas = await query("SELECT rol FROM usuario_modulos WHERE usuario_id = ? AND modulo = 'sat'", [id]);
    assert.deepStrictEqual(filas.map((f) => f.rol), ['contador']);
    const encendido = (await pedir('administrador', 'GET', permisosDe(id))).body.modulos.find((m) => m.modulo === 'sat');
    assert.strictEqual(encendido.tieneAcceso, true);
    assert.strictEqual(encendido.secciones[0].nivel, 'lectura');

    const apaga = await pedir('administrador', 'PUT', permisosDe(id), {
      // 133a: «efirma» también se abre por omisión para el contador, así que se apagan las dos secciones
      modulos: [
        {
          modulo: 'sat',
          secciones: [
            { seccion: 'monitoreo', nivel: 'sin_acceso' },
            { seccion: 'efirma', nivel: 'sin_acceso' },
          ],
        },
      ],
    });
    assert.strictEqual(apaga.statusCode, 200);
    const apagado = (await pedir('administrador', 'GET', permisosDe(id))).body.modulos.find((m) => m.modulo === 'sat');
    assert.strictEqual(apagado.tieneAcceso, false);
  });

  test('una excepción que sube a edicion se guarda; la cuenta la trae en su perfil', async () => {
    const id = cuentas.sat.id;
    const r = await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [{ modulo: 'sat', secciones: [{ seccion: 'monitoreo', nivel: 'edicion' }] }],
    });
    assert.strictEqual(r.statusCode, 200);
    const detalle = (await pedir('administrador', 'GET', permisosDe(id))).body.modulos.find((m) => m.modulo === 'sat');
    assert.strictEqual(detalle.secciones[0].personalizado, true);
  });

  test('a una sección que no existe en el módulo se le responde 400', async () => {
    const r = await pedir('administrador', 'PUT', permisosDe(cuentas.sat.id), {
      modulos: [{ modulo: 'sat', secciones: [{ seccion: 'inexistente', nivel: 'lectura' }] }],
    });
    assert.strictEqual(r.statusCode, 400);
  });
});

describe('Recursos Humanos: acceso por cuenta (139)', () => {
  const detalleRh = async (id) => (await pedir('administrador', 'GET', permisosDe(id))).body.modulos.find((m) => m.modulo === 'rh');

  test('el administrador tiene Recursos Humanos por su rol aunque no esté en la tabla', async () => {
    const rh = aplanar((await pedir('administrador', 'GET', permisosDe(cuentas.administrador.id))).body).rh;
    assert.strictEqual(rh.rol, 'rh');
    assert.strictEqual(rh.secciones.aprobaciones.nivel, 'edicion');
    assert.strictEqual(rh.secciones.calendario_ausencias.nivel, 'lectura');
    const perfil = await pedir('administrador', 'GET', '/auth/perfil');
    assert.ok(perfil.body.modulos.some((m) => m.modulo === 'rh' && m.rol === 'rh'));
    assert.strictEqual(perfil.body.permisos.rh.vacaciones_ajustes, 'edicion');
  });

  test('una cuenta sin el módulo lo ve apagado y sin acceso en todas sus secciones', async () => {
    const rh = await detalleRh(cuentas.rh.id);
    assert.strictEqual(rh.rol, null);
    assert.strictEqual(rh.tieneAcceso, false);
    for (const s of rh.secciones) assert.strictEqual(s.nivel, 'sin_acceso', s.seccion);
  });

  test('dar el rol empleado guarda la fila y la cuenta recibe los niveles de ese rol', async () => {
    const id = cuentas.rh.id;
    const r = await pedir('administrador', 'PUT', permisosDe(id), { modulos: [{ modulo: 'rh', rol: 'empleado' }] });
    assert.strictEqual(r.statusCode, 200);
    const filas = await query("SELECT rol FROM usuario_modulos WHERE usuario_id = ? AND modulo = 'rh'", [id]);
    assert.deepStrictEqual(filas.map((f) => f.rol), ['empleado']);
    const rh = aplanar((await pedir('administrador', 'GET', permisosDe(id))).body).rh;
    assert.strictEqual(rh.rol, 'empleado');
    assert.strictEqual(rh.secciones.mis_solicitudes.nivel, 'edicion');
    assert.strictEqual(rh.secciones.calendario_ausencias.nivel, 'lectura');
    assert.strictEqual(rh.secciones.aprobaciones.nivel, 'sin_acceso');
  });

  test('un empleado no recibe «Aprobaciones» ni siquiera con una excepción guardada', async () => {
    const id = cuentas.rh.id;
    await query(
      "INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', 'aprobaciones', 'edicion') ON DUPLICATE KEY UPDATE nivel = 'edicion'",
      [id],
    );
    const rh = aplanar((await pedir('administrador', 'GET', permisosDe(id))).body).rh;
    assert.strictEqual(rh.secciones.aprobaciones.nivel, 'sin_acceso');
    await query("DELETE FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'rh'", [id]);
  });

  test('una excepción que baja una sección de un empleado se guarda', async () => {
    const id = cuentas.rh.id;
    const r = await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [{ modulo: 'rh', secciones: [{ seccion: 'mis_solicitudes', nivel: 'lectura' }] }],
    });
    assert.strictEqual(r.statusCode, 200);
    const rh = aplanar(r.body).rh;
    assert.deepStrictEqual(
      { nivel: rh.secciones.mis_solicitudes.nivel, p: rh.secciones.mis_solicitudes.personalizado },
      { nivel: 'lectura', p: true },
    );
  });

  test('un rol que no existe en Recursos Humanos se rechaza con 400', async () => {
    for (const rol of ['contador', 'Empleado', 'inventado', 7]) {
      const r = await pedir('administrador', 'PUT', permisosDe(cuentas.rh.id), { modulos: [{ modulo: 'rh', rol }] });
      assert.strictEqual(r.statusCode, 400, String(rol));
      assert.match(r.body.mensaje, /rh, empleado/);
    }
    const filas = await query("SELECT rol FROM usuario_modulos WHERE usuario_id = ? AND modulo = 'rh'", [cuentas.rh.id]);
    assert.deepStrictEqual(filas.map((f) => f.rol), ['empleado']);
  });

  test('una sección que no existe en Recursos Humanos se rechaza con 400', async () => {
    const r = await pedir('administrador', 'PUT', permisosDe(cuentas.rh.id), {
      modulos: [{ modulo: 'rh', secciones: [{ seccion: 'monitoreo', nivel: 'lectura' }] }],
    });
    assert.strictEqual(r.statusCode, 400);
  });

  test('rol null quita el módulo a un empleado y borra sus excepciones; al administrador no', async () => {
    const del = await pedir('administrador', 'PUT', permisosDe(cuentas.rh.id), { modulos: [{ modulo: 'rh', rol: null }] });
    assert.strictEqual(del.statusCode, 200);
    assert.strictEqual((await detalleRh(cuentas.rh.id)).tieneAcceso, false);
    const filas = await query("SELECT 1 FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'rh'", [cuentas.rh.id]);
    assert.strictEqual(filas.length, 0);
    const otroAdmin = await crearUsuarioDePrueba('administrador');
    const r = await pedir('administrador', 'PUT', permisosDe(otroAdmin.id), { modulos: [{ modulo: 'rh', rol: null }] });
    assert.strictEqual(r.statusCode, 400);
  });

  test('el resumen del directorio lista el módulo con su rol', async () => {
    await pedir('administrador', 'PUT', permisosDe(cuentas.rh.id), { modulos: [{ modulo: 'rh', rol: 'rh' }] });
    const r = await pedir('administrador', 'GET', '/ajustes/usuarios/permisos');
    const fila = r.body.usuarios.find((u) => u.id === cuentas.rh.id);
    assert.ok(fila.modulos.some((m) => m.modulo === 'rh' && m.rol === 'rh'));
  });
});

describe('PUT /ajustes/usuarios/:id/permisos', () => {
  test('una excepción que baja el nivel se guarda, se refleja en el GET y registra quién la hizo', async () => {
    const id = cuentas.objetivo.id;
    const r = await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'mi_trabajo', nivel: 'lectura' }] }],
    });
    assert.strictEqual(r.statusCode, 200);
    const s = aplanar(r.body).seguimiento.secciones.mi_trabajo;
    assert.deepStrictEqual(
      { nivel: s.nivel, del: s.nivelDelRol, p: s.personalizado },
      { nivel: 'lectura', del: 'edicion', p: true },
    );
    const filas = await filasDePermisos(id);
    assert.deepStrictEqual(
      filas.map((f) => [f.modulo, f.seccion, f.nivel, f.actualizado_por]),
      [['seguimiento', 'mi_trabajo', 'lectura', cuentas.administrador.id]],
    );
    const otra = aplanar((await pedir('administrador', 'GET', permisosDe(id))).body).seguimiento.secciones;
    assert.strictEqual(otra.mi_trabajo.nivel, 'lectura');
    assert.strictEqual(otra.mi_resumen.nivel, 'edicion');
  });

  test('una excepción que sube el nivel (de sin_acceso a edicion) también se guarda', async () => {
    const id = cuentas.objetivo.id;
    const r = await pedir('usuarios_de_sistema', 'PUT', permisosDe(id), {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'directorio', nivel: 'edicion' }] }],
    });
    assert.strictEqual(r.statusCode, 200);
    const s = aplanar(r.body).seguimiento.secciones.directorio;
    assert.deepStrictEqual(
      { nivel: s.nivel, del: s.nivelDelRol, p: s.personalizado },
      { nivel: 'edicion', del: 'sin_acceso', p: true },
    );
  });

  test('mandar el nivel del rol borra la excepción', async () => {
    const id = cuentas.objetivo.id;
    const r = await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [
        {
          modulo: 'seguimiento',
          secciones: [
            { seccion: 'mi_trabajo', nivel: 'edicion' },
            { seccion: 'directorio', nivel: 'sin_acceso' },
          ],
        },
      ],
    });
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual((await filasDePermisos(id)).length, 0);
    assert.strictEqual(aplanar(r.body).seguimiento.secciones.mi_trabajo.personalizado, false);
  });

  test('cambia el rol en Documentos y sus secciones salen del nuevo rol', async () => {
    const id = cuentas.objetivo.id;
    const r = await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [{ modulo: 'documentos', rol: 'practicante' }],
    });
    assert.strictEqual(r.statusCode, 200);
    const doc = aplanar(r.body).documentos;
    assert.strictEqual(doc.rol, 'practicante');
    assert.strictEqual(doc.secciones.dashboard.nivel, 'lectura');
    assert.strictEqual(doc.secciones.recepcion.nivel, 'sin_acceso');
    const filas = await query("SELECT rol FROM usuario_modulos WHERE usuario_id = ? AND modulo = 'documentos'", [id]);
    assert.deepStrictEqual(
      filas.map((f) => f.rol),
      ['practicante'],
    );
  });

  test('con rol null se quita Documentos y sus excepciones; sus secciones vuelven a sin_acceso', async () => {
    const id = cuentas.objetivo.id;
    await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [{ modulo: 'documentos', secciones: [{ seccion: 'recepcion', nivel: 'edicion' }] }],
    });
    assert.strictEqual((await filasDePermisos(id)).length, 1);
    const r = await pedir('administrador', 'PUT', permisosDe(id), { modulos: [{ modulo: 'documentos', rol: null }] });
    assert.strictEqual(r.statusCode, 200);
    const doc = aplanar(r.body).documentos;
    assert.strictEqual(doc.rol, null);
    assert.strictEqual(doc.secciones.recepcion.nivel, 'sin_acceso');
    assert.strictEqual((await filasDePermisos(id)).length, 0);
  });

  test('a un administrador no se le quita Documentos con rol null (400)', async () => {
    const otroAdmin = await crearUsuarioDePrueba('administrador');
    const r = await pedir('administrador', 'PUT', permisosDe(otroAdmin.id), {
      modulos: [{ modulo: 'documentos', rol: null }],
    });
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, /administrador/);
  });

  test('es atómico: si una sección es inválida no se guarda el cambio de rol ni lo demás', async () => {
    const id = cuentas.objetivo.id;
    const r = await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [
        { modulo: 'documentos', rol: 'sistemas' },
        {
          modulo: 'seguimiento',
          secciones: [
            { seccion: 'mi_trabajo', nivel: 'lectura' },
            { seccion: 'no_existe', nivel: 'lectura' },
          ],
        },
      ],
    });
    assert.strictEqual(r.statusCode, 400);
    assert.strictEqual((await filasDePermisos(id)).length, 0);
    const filas = await query("SELECT rol FROM usuario_modulos WHERE usuario_id = ? AND modulo = 'documentos'", [id]);
    assert.strictEqual(filas.length, 0);
  });

  test('una sección de un módulo al que la cuenta no tiene acceso se rechaza con 400 y deshace el resto', async () => {
    const id = cuentas.objetivo.id;
    const r = await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [
        { modulo: 'seguimiento', secciones: [{ seccion: 'mi_trabajo', nivel: 'lectura' }] },
        { modulo: 'documentos', secciones: [{ seccion: 'recepcion', nivel: 'edicion' }] },
      ],
    });
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, /sobre/);
    assert.strictEqual((await filasDePermisos(id)).length, 0);
  });

  test('validaciones 400: módulo, sección, nivel, rol y forma del cuerpo', async () => {
    const id = cuentas.objetivo.id;
    const casos = [
      {},
      { modulos: 'x' },
      { modulos: [{ modulo: 'inexistente' }] },
      { modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'inexistente', nivel: 'lectura' }] }] },
      { modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'mi_trabajo', nivel: 'super' }] }] },
      { modulos: [{ modulo: 'seguimiento', secciones: 'x' }] },
      { modulos: [{ modulo: 'documentos', rol: 'cliente' }] },
      { modulos: [{ modulo: 'documentos', rol: 'jefe' }] },
    ];
    for (const cuerpo of casos) {
      const r = await pedir('administrador', 'PUT', permisosDe(id), cuerpo);
      assert.strictEqual(r.statusCode, 400, JSON.stringify(cuerpo));
      assert.match(r.body.mensaje, /sobre/);
    }
    assert.strictEqual((await filasDePermisos(id)).length, 0);
  });

  test('«Honorarios» solo admite sin_acceso o edicion: lectura da 400 en tres partes y no guarda nada (119)', async () => {
    const id = cuentas.objetivo.id;
    const r = await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'honorarios', nivel: 'lectura' }] }],
    });
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, /Honorarios/);
    assert.match(r.body.mensaje, / sobre .+: .+/);
    assert.strictEqual((await filasDePermisos(id)).length, 0);
    for (const nivel of ['edicion', 'sin_acceso']) {
      const ok = await pedir('administrador', 'PUT', permisosDe(id), {
        modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'honorarios', nivel }] }],
      });
      assert.strictEqual(ok.statusCode, 200, nivel);
    }
    await query('DELETE FROM usuario_permisos WHERE usuario_id = ?', [id]);
  });

  test('«Honorarios» con lectura es atómico: no se guarda tampoco el resto del cuerpo (119)', async () => {
    const id = cuentas.objetivo.id;
    const r = await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [
        {
          modulo: 'seguimiento',
          secciones: [
            { seccion: 'mi_trabajo', nivel: 'lectura' },
            { seccion: 'honorarios', nivel: 'lectura' },
          ],
        },
      ],
    });
    assert.strictEqual(r.statusCode, 400);
    assert.strictEqual((await filasDePermisos(id)).length, 0);
  });

  test('404 si la cuenta no existe', async () => {
    const r = await pedir('administrador', 'PUT', permisosDe(99999999), { modulos: [] });
    assert.strictEqual(r.statusCode, 404);
  });

  test('nadie cambia sus propios permisos (403), ni administrador ni sistemas', async () => {
    for (const quien of ['administrador', 'usuarios_de_sistema']) {
      const r = await pedir(quien, 'PUT', permisosDe(cuentas[quien].id), {
        modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'calendario', nivel: 'lectura' }] }],
      });
      assert.strictEqual(r.statusCode, 403, quien);
      assert.strictEqual((await filasDePermisos(cuentas[quien].id)).length, 0);
    }
  });

  test('contador, auxiliar y recepcionista reciben 403 al guardar', async () => {
    for (const quien of ['contador', 'auxiliar', 'recepcionista']) {
      const r = await pedir(quien, 'PUT', permisosDe(cuentas.objetivo.id), { modulos: [] });
      assert.strictEqual(r.statusCode, 403, quien);
    }
  });
});

describe('permisos en login y perfil', () => {
  test('login y /auth/perfil traen permisos ya calculados y conservan los campos que tenían', async () => {
    const id = cuentas.objetivo.id;
    await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'mi_trabajo', nivel: 'lectura' }] }],
    });
    const login = await peticion(servidor.puerto, 'POST', '/auth/login', {
      correo: cuentas.objetivo.correo,
      password: cuentas.objetivo.password,
    });
    assert.strictEqual(login.statusCode, 200);
    for (const campo of ['token', 'rol', 'id', 'nombre', 'correo', 'modulos', 'actividades_habilitadas']) {
      assert.ok(campo in login.body, campo);
    }
    const perfil = await peticion(servidor.puerto, 'GET', '/auth/perfil', undefined, login.body.token);
    for (const cuerpo of [login.body, perfil.body]) {
      assert.deepStrictEqual(Object.keys(cuerpo.permisos), ['seguimiento', 'documentos', 'sat', 'rh']);
      assert.strictEqual(cuerpo.permisos.seguimiento.mi_trabajo, 'lectura');
      assert.strictEqual(cuerpo.permisos.seguimiento.mi_resumen, 'edicion');
      assert.strictEqual(cuerpo.permisos.seguimiento.resumen_equipo, 'sin_acceso');
      for (const seccion of seccionesDe('documentos')) {
        assert.strictEqual(cuerpo.permisos.documentos[seccion], 'sin_acceso');
      }
      // Un contador sin la fila del módulo no entra a Monitoreo SAT.
      assert.strictEqual(cuerpo.permisos.sat.monitoreo, 'sin_acceso');
    }
  });

  test('el perfil del administrador trae Monitoreo SAT por su rol', async () => {
    const perfil = await pedir('administrador', 'GET', '/auth/perfil');
    assert.strictEqual(perfil.body.permisos.sat.monitoreo, 'edicion');
    assert.ok(perfil.body.modulos.some((m) => m.modulo === 'sat' && m.rol === 'administrador'));
  });

  test('el perfil del administrador trae Documentos por su rol', async () => {
    const perfil = await pedir('administrador', 'GET', '/auth/perfil');
    assert.strictEqual(perfil.body.permisos.documentos.recepcion, 'edicion');
    assert.strictEqual(perfil.body.permisos.seguimiento.resumen_equipo, 'edicion');
  });
});

describe('GET /ajustes/usuarios/permisos (resumen para el directorio, 65b)', () => {
  const resumenDe = async (quien, id) => {
    const r = await pedir(quien, 'GET', '/ajustes/usuarios/permisos');
    assert.strictEqual(r.statusCode, 200);
    return r.body.usuarios.find((u) => u.id === id);
  };

  test('lista a cada cuenta con sus módulos y su rol en cada uno', async () => {
    const id = cuentas.objetivo.id;
    await query('DELETE FROM usuario_permisos WHERE usuario_id = ?', [id]);
    await ponerModuloDocumentos(id, 'recepcionista');
    const fila = await resumenDe('administrador', id);
    assert.deepStrictEqual(fila.modulos, [
      { modulo: 'documentos', rol: 'recepcionista' },
      { modulo: 'seguimiento', rol: 'contador' },
    ]);
    assert.strictEqual(fila.personalizado, false);
    const admin = await resumenDe('administrador', cuentas.administrador.id);
    assert.deepStrictEqual(admin.modulos[0], { modulo: 'documentos', rol: 'administrador' });
  });

  test('marca como personalizada solo a quien tiene una excepción que difiere del rol', async () => {
    const id = cuentas.objetivo.id;
    await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'mi_trabajo', nivel: 'lectura' }] }],
    });
    assert.strictEqual((await resumenDe('administrador', id)).personalizado, true);
    assert.strictEqual((await resumenDe('administrador', cuentas.auxiliar.id)).personalizado, false);
    await pedir('administrador', 'PUT', permisosDe(id), {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'mi_trabajo', nivel: 'edicion' }] }],
    });
    assert.strictEqual((await resumenDe('administrador', id)).personalizado, false);
  });

  test('no filtra datos de la cuenta y sistemas también puede consultarlo', async () => {
    const r = await pedir('usuarios_de_sistema', 'GET', '/ajustes/usuarios/permisos');
    assert.strictEqual(r.statusCode, 200);
    assert.ok(!JSON.stringify(r.body).match(/password|hash|correo/i));
  });

  test('contador, auxiliar y recepcionista reciben 403', async () => {
    for (const quien of ['contador', 'auxiliar', 'recepcionista']) {
      assert.strictEqual((await pedir(quien, 'GET', '/ajustes/usuarios/permisos')).statusCode, 403, quien);
    }
  });
});
