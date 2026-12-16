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

/**
 * Permisos por sección aplicados en Seguimiento (rebanada 65d).
 * - Cada ruta de seguimiento que pertenece a una sección pasa por `requierePermiso` (prueba de inventario).
 * - sin_acceso → 403 en formato de seguimiento ({ mensaje } de tres partes); lectura → solo GET;
 *   subir una sección a quien no la tiene → solo sus propios registros (resumen_equipo: su equipo, 65e).
 * - Sin excepciones, nadie gana ni pierde acceso: lo comprueba `autorizacionMatriz.test.js` (tabla rol × ruta).
 * Requiere MariaDB. Solo crea y borra datos `zz_test_`.
 */

const ID_INEXISTENTE = 99999999;
const VENCE = '2027-02-26';

let servidor;
const cuentas = {};
const tokens = {};
let clienteGeneral;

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

function auditoriaValida(clienteId) {
  return {
    cliente_id: clienteId,
    no_expediente: 'VDM-EJEMPLO-001/2026',
    dependencia: 'SAT – ADAF',
    tipo_auditoria: 'Visita Domiciliaria',
    estatal: false,
    periodo_inicio: '01-01-2023',
    periodo_final: '31-12-2023',
    fecha_inicio: '15-02-2026',
    fecha_vencimiento: '15-02-2027',
  };
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  const roles = {
    administrador: 'administrador',
    contador: 'contador',
    auxiliar: 'auxiliar',
    recepcionista: 'recepcionista',
    sistema: 'usuarios_de_sistema',
  };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  clienteGeneral = await crearClienteDePrueba(cuentas.contador.id);
});

after(async () => {
  await restablecer();
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('inventario: toda ruta de una sección pasa por requierePermiso', () => {
  // Rutas de seguimiento que NO pertenecen a una sección (perfil, avisos, ajustes, auth, cartera, «Mis actividades»…).
  const FUERA_DE_SECCION = new Set([
    'actividadRoutes',
    // Ajustes (rebanada 75): solo PATCH /clientes/:id pide la sección «clientes_ajustes» con requierePermiso; las
    // lecturas del catálogo la combinan con el rol (requireConsultaClientesAjustes) y el resto sigue con el rol.
    'ajustesRoutes:get:/clientes',
    'ajustesRoutes:get:/contadores',
    'ajustesRoutes:get:/grupos',
    'ajustesRoutes:post:/clientes',
    'ajustesRoutes:put:/clientes/:id/contadores',
    'ajustesRoutes:get:/usuarios/permisos',
    'ajustesRoutes:get:/usuarios/:id/permisos',
    'ajustesRoutes:put:/usuarios/:id/permisos',
    'authRoutes',
    'clienteRoutes:/', // «Mis actividades»
    'clienteRoutes:/mi-cartera',
    'clienteRoutes:/catalogo',
    'clienteRoutes:/vinculos',
    'clienteRoutes:/vinculos/:clienteId',
    'eventosRoutes',
    'informeRoutes:get:/tiempo',
    'jornadaRoutes',
    'notificacionRoutes',
    'tiempoRoutes',
    'tipoActividadRoutes',
    // «Mi perfil»: equipo del contador y a quién apoya el auxiliar (siguen con el rol)
    'counterRoutes:/:id/auxiliares',
    'counterRoutes:/:id/auxiliares-disponibles',
    'counterRoutes:/:id/contadores-que-me-tienen-como-auxiliar',
    'counterRoutes:/:id/auxiliares/:auxiliarId',
    'userRoutes:/:id/contadores',
    'userRoutes:post:/',
    'userRoutes:/restablecer-contrasena',
    'userRoutes:patch:/:id',
  ]);

  const MODULOS = [
    'caseRoutes',
    'counterRoutes',
    'auditoriaRoutes',
    'juntaRoutes',
    'honorarioRoutes',
    'clienteRoutes',
    'userRoutes',
    'actividadRoutes',
    'ajustesRoutes',
    'authRoutes',
    'eventosRoutes',
    'informeRoutes',
    'jornadaRoutes',
    'notificacionRoutes',
    'tiempoRoutes',
    'tipoActividadRoutes',
  ];

  test('las rutas de secciones llevan permisoPorSeccion y las demás están declaradas como fuera de sección', () => {
    const sinPermiso = [];
    for (const nombre of MODULOS) {
      const router = require(`../src/routes/${nombre}`);
      for (const capa of router.stack.filter((c) => c.route)) {
        const metodos = Object.keys(capa.route.methods);
        const lleva = capa.route.stack.some((c) => c.handle.name === 'permisoPorSeccion');
        const declarada = metodos.some(
          (m) =>
            FUERA_DE_SECCION.has(nombre) ||
            FUERA_DE_SECCION.has(`${nombre}:${capa.route.path}`) ||
            FUERA_DE_SECCION.has(`${nombre}:${m}:${capa.route.path}`),
        );
        if (!lleva && !declarada) sinPermiso.push(`${metodos.join('/').toUpperCase()} ${nombre} ${capa.route.path}`);
        if (lleva && declarada) sinPermiso.push(`(declarada fuera de sección pero con permiso) ${nombre} ${capa.route.path}`);
      }
    }
    assert.deepStrictEqual(sinPermiso, []);
  });
});

describe('sin_acceso → 403 en formato de seguimiento', () => {
  const CASOS = [
    ['mi_trabajo', 'contador', 'GET', '/casos/sin-cliente'],
    ['mi_trabajo', 'contador', 'POST', '/casos', {}],
    ['resumen_equipo', 'administrador', 'GET', '/contadores/resumen'],
    ['resumen_equipo', 'administrador', 'GET', `/contadores/${ID_INEXISTENTE}/casos`],
    ['resumen_equipo', 'administrador', 'GET', '/contadores/casos-importantes'],
    ['resumen_equipo', 'administrador', 'GET', '/auditorias/calendario'],
    ['auditorias', 'contador', 'GET', '/auditorias'],
    ['auditorias', 'administrador', 'POST', '/auditorias', {}],
    ['calendario', 'recepcionista', 'GET', '/juntas'],
    ['calendario', 'administrador', 'POST', '/juntas', {}],
    ['directorio', 'recepcionista', 'GET', '/usuarios'],
  ];
  for (const [seccion, quien, metodo, ruta, cuerpo] of CASOS) {
    test(`${seccion} sin acceso: ${metodo} ${ruta} para ${quien}`, async () => {
      await restablecer();
      await fijar(quien, seccion, 'sin_acceso');
      const r = await pedir(quien, metodo, ruta, cuerpo);
      assert.strictEqual(r.statusCode, 403);
      assert.strictEqual(r.body.error, undefined, 'seguimiento no usa el formato { error, mensaje } de /doc');
      assert.match(r.body.mensaje, /^[^:]+ sobre [^:]+: .+/, 'mensaje de tres partes');
      assert.match(r.body.mensaje, /Pide a un administrador/);
      await restablecer();
    });
  }

  test('el cambio aplica en la siguiente petición, sin volver a entrar', async () => {
    await restablecer();
    assert.notStrictEqual((await pedir('contador', 'GET', '/auditorias')).statusCode, 403);
    await fijar('contador', 'auditorias', 'sin_acceso');
    assert.strictEqual((await pedir('contador', 'GET', '/auditorias')).statusCode, 403);
    await restablecer();
    assert.notStrictEqual((await pedir('contador', 'GET', '/auditorias')).statusCode, 403);
  });
});

describe('lectura: los GET pasan y las escrituras dan 403', () => {
  const SECCIONES = {
    mi_trabajo: {
      quien: 'contador',
      lectura: [['GET', '/casos/mis-casos'], ['GET', '/casos/sin-cliente']],
      edicion: [
        ['POST', '/casos', {}],
        ['PATCH', `/casos/${ID_INEXISTENTE}`, {}],
        ['PUT', `/casos/${ID_INEXISTENTE}/cliente`, {}],
        ['PATCH', `/casos/${ID_INEXISTENTE}/responsable`, {}],
        ['POST', '/casos/para-mi-auxiliar', {}],
      ],
    },
    resumen_equipo: {
      quien: 'administrador',
      lectura: [['GET', '/contadores'], ['GET', '/contadores/resumen'], ['GET', `/contadores/${ID_INEXISTENTE}/conteos`]],
      edicion: [
        ['PATCH', `/casos/${ID_INEXISTENTE}/prioridad`, {}],
        ['POST', `/contadores/${ID_INEXISTENTE}/casos`, {}],
      ],
    },
    auditorias: {
      quien: 'contador',
      lectura: [['GET', '/auditorias'], ['GET', '/auditorias/fases'], ['GET', `/auditorias/${ID_INEXISTENTE}`]],
      edicion: [
        ['POST', '/auditorias', {}],
        ['PATCH', `/auditorias/${ID_INEXISTENTE}`, {}],
        ['POST', `/auditorias/${ID_INEXISTENTE}/eventos`, {}],
        ['DELETE', `/auditorias/${ID_INEXISTENTE}/eventos/1`],
        ['POST', `/auditorias/${ID_INEXISTENTE}/mensajes`, {}],
      ],
    },
    calendario: {
      quien: 'administrador',
      lectura: [['GET', '/juntas'], ['GET', '/juntas/participantes-disponibles'], ['GET', `/juntas/${ID_INEXISTENTE}`]],
      edicion: [
        ['POST', '/juntas', {}],
        ['PATCH', `/juntas/${ID_INEXISTENTE}`, {}],
        ['PATCH', `/juntas/${ID_INEXISTENTE}/respuesta`, {}],
        ['DELETE', `/juntas/${ID_INEXISTENTE}`],
      ],
    },
  };

  for (const [seccion, { quien, lectura, edicion }] of Object.entries(SECCIONES)) {
    test(`${seccion} en lectura para ${quien}`, async () => {
      await restablecer();
      await fijar(quien, seccion, 'lectura');
      for (const [metodo, ruta, cuerpo] of lectura) {
        const r = await pedir(quien, metodo, ruta, cuerpo);
        assert.notStrictEqual(r.statusCode, 403, `${metodo} ${ruta}`);
      }
      for (const [metodo, ruta, cuerpo] of edicion) {
        const r = await pedir(quien, metodo, ruta, cuerpo);
        assert.strictEqual(r.statusCode, 403, `${metodo} ${ruta}`);
        assert.match(r.body.mensaje, /Solo puedes consultar/);
      }
      await restablecer();
    });
  }
});

describe('subir una sección a quien no la tiene', () => {
  test('mi_trabajo a una recepcionista: registra y ve solo sus casos', async () => {
    await restablecer();
    const ajeno = await crearCasoDePrueba(cuentas.contador.id);
    assert.strictEqual((await pedir('recepcionista', 'GET', '/casos/sin-cliente')).statusCode, 403);

    await fijar('recepcionista', 'mi_trabajo', 'edicion');
    const alta = await pedir('recepcionista', 'POST', '/casos', {
      cliente_id: clienteGeneral.id,
      prioridad: 'Alta',
      fecha_vencimiento: VENCE,
    });
    assert.strictEqual(alta.statusCode, 201, JSON.stringify(alta.body));
    const propioId = alta.body.caso.id;

    const lista = await pedir('recepcionista', 'GET', '/casos/mis-casos');
    assert.strictEqual(lista.statusCode, 200);
    const ids = lista.body.casos.map((c) => c.id);
    assert.deepStrictEqual(ids, [propioId], 'solo su caso');
    assert.ok(!ids.includes(ajeno));

    assert.strictEqual((await pedir('recepcionista', 'PATCH', `/casos/${ajeno}`, { estado: 'Finalizado' })).statusCode, 403);
    // No gana lo que es del contador: pasar casos ni gestionar auxiliares.
    assert.strictEqual((await pedir('recepcionista', 'PATCH', `/casos/${propioId}/responsable`, {})).statusCode, 403);
    assert.strictEqual((await pedir('recepcionista', 'GET', `/contadores/${cuentas.recepcionista.id}/auxiliares`)).statusCode, 403);
    await restablecer();
  });

  // Decisión del usuario (2026-12-02): «Auditorías» solo es para administrador y contador.
  for (const quien of ['auxiliar', 'recepcionista', 'sistema']) {
    test(`auditorias no se le puede dar a ${quien}: PUT responde 400 y no guarda nada`, async () => {
      await restablecer();
      for (const nivel of ['lectura', 'edicion']) {
        const r = await pedir('administrador', 'PUT', `/ajustes/usuarios/${cuentas[quien].id}/permisos`, {
          modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'auditorias', nivel }] }],
        });
        assert.strictEqual(r.statusCode, 400, JSON.stringify(r.body));
        assert.match(r.body.mensaje, /Auditorías/);
        assert.match(r.body.mensaje, /administradores y contadores/);
      }
      const filas = await query("SELECT 1 FROM usuario_permisos WHERE usuario_id = ? AND seccion = 'auditorias'", [
        cuentas[quien].id,
      ]);
      assert.strictEqual(filas.length, 0);
    });

    test(`auditorias: una excepción ya guardada de ${quien} no da acceso (403)`, async () => {
      await restablecer();
      await fijar(quien, 'auditorias', 'edicion');
      assert.strictEqual((await pedir(quien, 'GET', '/auditorias')).statusCode, 403);
      assert.strictEqual((await pedir(quien, 'POST', '/auditorias', auditoriaValida(clienteGeneral.id))).statusCode, 403);
      await restablecer();
    });
  }

  test('resumen_equipo a un contador: ve solo su equipo (65e); editar exige edicion', async () => {
    await restablecer();
    const delOtro = await crearCasoDePrueba(cuentas.auxiliar.id);
    assert.strictEqual((await pedir('contador', 'GET', '/contadores/resumen')).statusCode, 403);

    await fijar('contador', 'resumen_equipo', 'lectura');
    const resumen = await pedir('contador', 'GET', '/contadores/resumen');
    assert.strictEqual(resumen.statusCode, 200);
    const lista = await pedir('contador', 'GET', '/contadores');
    assert.strictEqual(lista.statusCode, 200);
    assert.deepStrictEqual(
      lista.body.contadores.map((c) => c.id),
      [cuentas.contador.id],
    );
    // El auxiliar de esta prueba no apoya a este contador: no es de su equipo.
    assert.strictEqual((await pedir('contador', 'GET', `/contadores/${cuentas.auxiliar.id}/casos`)).statusCode, 403);
    assert.strictEqual((await pedir('contador', 'PATCH', `/casos/${delOtro}/prioridad`, { prioridad: 'Alta' })).statusCode, 403);
    assert.strictEqual((await pedir('contador', 'GET', '/contadores/casos-importantes')).statusCode, 200);
    assert.strictEqual((await pedir('contador', 'GET', '/auditorias/calendario')).statusCode, 200);

    await fijar('contador', 'resumen_equipo', 'edicion');
    // Con edición sigue sin tocar casos de fuera de su equipo (el detalle por equipo está en resumenEquipoPorEquipo.test.js).
    const cambio = await pedir('contador', 'PATCH', `/casos/${delOtro}/prioridad`, { prioridad: 'Alta' });
    assert.strictEqual(cambio.statusCode, 403, JSON.stringify(cambio.body));
    await restablecer();
  });

  test('el administrador elige contadores en Auditorías aunque pierda el Resumen del equipo; el contador no gana la lista', async () => {
    await restablecer();
    await fijar('administrador', 'resumen_equipo', 'sin_acceso');
    assert.strictEqual((await pedir('administrador', 'GET', '/contadores')).statusCode, 200);
    assert.strictEqual((await pedir('administrador', 'GET', '/contadores/resumen')).statusCode, 403);
    await fijar('administrador', 'auditorias', 'sin_acceso');
    assert.strictEqual((await pedir('administrador', 'GET', '/contadores')).statusCode, 403);
    assert.strictEqual((await pedir('contador', 'GET', '/contadores')).statusCode, 403);
    await restablecer();
  });

  test('calendario de una cuenta de sistema: lo trae en edición por omisión (73)', async () => {
    await restablecer();
    const lista = await pedir('sistema', 'GET', '/juntas?desde=2031-03-01&hasta=2031-03-31');
    assert.strictEqual(lista.statusCode, 200, JSON.stringify(lista.body));
    // Con la sesión y el cuerpo vacío, el alta llega a la validación: no la bloquea el permiso.
    assert.strictEqual((await pedir('sistema', 'POST', '/juntas', {})).statusCode, 400);
    // En lectura ya no puede escribir.
    await fijar('sistema', 'calendario', 'lectura');
    assert.strictEqual((await pedir('sistema', 'POST', '/juntas', {})).statusCode, 403);
    await restablecer();
  });

  test('directorio a un contador: consulta el directorio; bajarlo a la recepcionista se lo quita', async () => {
    await restablecer();
    assert.strictEqual((await pedir('contador', 'GET', '/usuarios')).statusCode, 403);
    await fijar('contador', 'directorio', 'lectura');
    assert.strictEqual((await pedir('contador', 'GET', '/usuarios')).statusCode, 200);
    // El directorio es solo consulta: las escrituras de /usuarios siguen siendo del administrador y sistemas.
    assert.strictEqual((await pedir('contador', 'POST', '/usuarios', {})).statusCode, 403);

    await fijar('recepcionista', 'directorio', 'sin_acceso');
    assert.strictEqual((await pedir('recepcionista', 'GET', '/usuarios')).statusCode, 403);
    // El administrador y sistemas siguen usando el directorio desde Ajustes, con o sin la sección.
    assert.strictEqual((await pedir('administrador', 'GET', '/usuarios')).statusCode, 200);
    assert.strictEqual((await pedir('sistema', 'GET', '/usuarios')).statusCode, 200);
    await restablecer();
  });

  test('mis-casos lo abren Mi trabajo, Mi resumen y el calendario (vencimientos): con las tres en sin acceso, 403', async () => {
    await restablecer();
    await fijar('contador', 'mi_trabajo', 'sin_acceso');
    assert.strictEqual((await pedir('contador', 'GET', '/casos/mis-casos')).statusCode, 200, 'aún lo abre mi_resumen');
    await fijar('contador', 'mi_resumen', 'sin_acceso');
    await fijar('contador', 'calendario', 'sin_acceso');
    const r = await pedir('contador', 'GET', '/casos/mis-casos');
    assert.strictEqual(r.statusCode, 403);
    assert.match(r.body.mensaje, /Mi trabajo.*Mi resumen.*Mi Calendario/);
    await restablecer();
  });

  test('una cuenta sin el módulo seguimiento no entra a sus secciones', async () => {
    await restablecer();
    await query("DELETE FROM usuario_modulos WHERE usuario_id = ? AND modulo = 'seguimiento'", [cuentas.auxiliar.id]);
    assert.strictEqual((await pedir('auxiliar', 'GET', '/casos/mis-casos')).statusCode, 403);
    await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'seguimiento', NULL)", [
      cuentas.auxiliar.id,
    ]);
    assert.strictEqual((await pedir('auxiliar', 'GET', '/casos/mis-casos')).statusCode, 200);
  });
});
