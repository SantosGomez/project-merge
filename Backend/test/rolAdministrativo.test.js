const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  registrarUsuarioCreado,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');

/**
 * Rol administrativo (rebanada 66a, 2026-12-02):
 * - El usuario de sistema la da de alta y la edita desde Ajustes → Usuarios.
 * - Por ahora solo entra a «Mi Calendario» y funciona como un contador: organiza juntas, es invitable y responde.
 * - No tiene los privilegios de la recepcionista (no actúa por administradores) ni acceso a nada más.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo usa y borra datos `zz_test_`.
 */

let servidor;
let sistema;
let administrativo;
let contador;
let administrador;
let tokenSistema;
let tokenAdministrativo;
let tokenContador;
let tokenAdministrador;

const pedir = (metodo, ruta, cuerpo, token) => peticion(servidor.puerto, metodo, ruta, cuerpo, token);
const cuerpoJunta = (extra = {}) => ({
  titulo: 'zz_test junta administrativo',
  inicio: '2036-02-12 09:00',
  fin: '2036-02-12 10:00',
  ...extra,
});

describe('rol administrativo', () => {
  before(async () => {
    await prepararBaseDeDatos();
    sistema = await crearUsuarioDePrueba('usuarios_de_sistema');
    administrativo = await crearUsuarioDePrueba('administrativo');
    contador = await crearUsuarioDePrueba('contador');
    administrador = await crearUsuarioDePrueba('administrador');
    servidor = await iniciarServidor();
    tokenSistema = await iniciarSesion(servidor.puerto, sistema.correo, sistema.password);
    tokenAdministrativo = await iniciarSesion(servidor.puerto, administrativo.correo, administrativo.password);
    tokenContador = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
    tokenAdministrador = await iniciarSesion(servidor.puerto, administrador.correo, administrador.password);
  });

  after(async () => {
    await servidor.cerrar();
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test('el rol se guarda tal cual en la base (no queda vacío)', async () => {
    const perfil = await pedir('GET', '/auth/perfil', undefined, tokenAdministrativo);
    assert.strictEqual(perfil.statusCode, 200);
    assert.strictEqual(perfil.body.rol, 'administrativo');
  });

  test('el usuario de sistema da de alta una cuenta administrativo', async () => {
    const correo = `zz_test_administrativo_alta_${Date.now()}@prueba.local`;
    registrarUsuarioCreado(correo);
    const respuesta = await pedir(
      'POST',
      '/usuarios',
      { nombre: 'zz_test_ Administrativo alta', correo, password: 'Administrativo1234', rol: 'administrativo' },
      tokenSistema
    );
    assert.strictEqual(respuesta.statusCode, 201, JSON.stringify(respuesta.body));
    const directorio = await pedir('GET', '/usuarios', undefined, tokenSistema);
    assert.strictEqual(directorio.body.usuarios.find((u) => u.correo === correo).rol, 'administrativo');
  });

  test('el usuario de sistema edita el rol de una cuenta a administrativo', async () => {
    const cuenta = await crearUsuarioDePrueba('auxiliar');
    const respuesta = await pedir(
      'PATCH',
      `/usuarios/${cuenta.id}`,
      { nombre: cuenta.nombre, correo: cuenta.correo, rol: 'administrativo' },
      tokenSistema
    );
    assert.strictEqual(respuesta.statusCode, 200, JSON.stringify(respuesta.body));
    const directorio = await pedir('GET', '/usuarios', undefined, tokenSistema);
    assert.strictEqual(directorio.body.usuarios.find((u) => u.id === cuenta.id).rol, 'administrativo');
  });

  test('un rol que no existe se rechaza y el aviso incluye al administrativo', async () => {
    const respuesta = await pedir(
      'POST',
      '/usuarios',
      { nombre: 'zz_test_ rol raro', correo: `zz_test_rol_raro_${Date.now()}@prueba.local`, password: 'Administrativo1234', rol: 'Administrativo ' },
      tokenSistema
    );
    assert.strictEqual(respuesta.statusCode, 400);
    assert.match(respuesta.body.mensaje, /administrativo/);
  });

  test('en Permisos trae «Mi Calendario» y «Honorarios» en edición; el resto, sin acceso', async () => {
    const respuesta = await pedir('GET', `/ajustes/usuarios/${administrativo.id}/permisos`, undefined, tokenSistema);
    assert.strictEqual(respuesta.statusCode, 200, JSON.stringify(respuesta.body));
    const seguimiento = respuesta.body.modulos.find((m) => m.modulo === 'seguimiento');
    const niveles = Object.fromEntries(seguimiento.secciones.map((s) => [s.seccion, s.nivel]));
    assert.deepStrictEqual(niveles, {
      resumen_equipo: 'sin_acceso',
      mi_resumen: 'sin_acceso',
      mi_trabajo: 'sin_acceso',
      auditorias: 'sin_acceso',
      calendario: 'edicion',
      directorio: 'sin_acceso',
      honorarios: 'edicion',
      clientes_ajustes: 'sin_acceso', // 75: solo por excepción
      cartera_clientes: 'sin_acceso', // 100: solo contador y auxiliar la reciben, por excepción
      cumplimientos: 'sin_acceso', // 104a: administrador, contador y auxiliar (este último por excepción)
      resumen_despacho: 'sin_acceso', // 105: solo el contador la recibe, por excepción
      obligaciones_ajustes: 'sin_acceso', // 121: solo el contador la recibe, por excepción
      proyectos: 'sin_acceso', // 128: solo por excepción (administrativo la puede recibir)
    });
  });

  test('organiza una junta e invita a un contador; el contador la responde', async () => {
    const alta = await pedir('POST', '/juntas', cuerpoJunta({ participantes: [contador.id] }), tokenAdministrativo);
    assert.strictEqual(alta.statusCode, 201, JSON.stringify(alta.body));
    assert.strictEqual(alta.body.junta.soy_organizador, true);
    const respuesta = await pedir('PATCH', `/juntas/${alta.body.junta.id}/respuesta`, { respuesta: 'aceptada' }, tokenContador);
    assert.strictEqual(respuesta.statusCode, 200, JSON.stringify(respuesta.body));
  });

  test('aparece entre los invitables y puede ser invitado y responder', async () => {
    const lista = await pedir('GET', '/juntas/participantes-disponibles', undefined, tokenContador);
    assert.ok(lista.body.usuarios.some((p) => p.id === administrativo.id), JSON.stringify(lista.body));

    const alta = await pedir(
      'POST',
      '/juntas',
      cuerpoJunta({ titulo: 'zz_test junta con invitada administrativa', participantes: [administrativo.id] }),
      tokenContador
    );
    assert.strictEqual(alta.statusCode, 201, JSON.stringify(alta.body));
    const detalle = await pedir('GET', `/juntas/${alta.body.junta.id}`, undefined, tokenAdministrativo);
    assert.strictEqual(detalle.statusCode, 200, JSON.stringify(detalle.body));
    const respuesta = await pedir('PATCH', `/juntas/${alta.body.junta.id}/respuesta`, { respuesta: 'aceptada' }, tokenAdministrativo);
    assert.strictEqual(respuesta.statusCode, 200, JSON.stringify(respuesta.body));
  });

  test('no tiene los privilegios de la recepcionista: no agenda ni responde por un administrador', async () => {
    const agendar = await pedir('POST', '/juntas', cuerpoJunta({ organizador_id: administrador.id }), tokenAdministrativo);
    assert.strictEqual(agendar.statusCode, 403, JSON.stringify(agendar.body));

    const junta = await pedir('POST', '/juntas', cuerpoJunta({ participantes: [administrador.id, administrativo.id] }), tokenContador);
    assert.strictEqual(junta.statusCode, 201, JSON.stringify(junta.body));
    const responder = await pedir(
      'PATCH',
      `/juntas/${junta.body.junta.id}/respuesta`,
      { respuesta: 'aceptada', en_nombre_de: administrador.id },
      tokenAdministrativo
    );
    assert.strictEqual(responder.statusCode, 403, JSON.stringify(responder.body));
  });

  test('la junta ajena de un administrador no se le abre completa, como a un tercero', async () => {
    const alta = await pedir('POST', '/juntas', cuerpoJunta({ titulo: 'zz_test junta ajena' }), tokenAdministrador);
    assert.strictEqual(alta.statusCode, 201, JSON.stringify(alta.body));
    const detalle = await pedir('GET', `/juntas/${alta.body.junta.id}`, undefined, tokenAdministrativo);
    assert.notStrictEqual(detalle.statusCode, 200, 'no puede ver la ficha completa de una junta ajena');
  });

  test('el resto de la API le responde 403', async () => {
    const intentos = [
      ['GET', '/contadores'],
      ['GET', '/contadores/resumen'],
      ['GET', '/auditorias'],
      ['POST', '/casos', {}],
      ['GET', '/usuarios'],
      ['POST', '/usuarios', { nombre: 'zz_test_ x', correo: 'zz_test_x@prueba.local', password: 'Administrativo1234', rol: 'contador' }],
      ['GET', '/ajustes/clientes'],
      ['GET', '/ajustes/usuarios/permisos'],
      ['GET', '/actividades'],
      ['GET', '/clientes/mi-cartera'],
      ['GET', '/doc/catalogos'],
      ['GET', '/doc/clientes'],
    ];
    for (const [metodo, ruta, cuerpo] of intentos) {
      const respuesta = await pedir(metodo, ruta, cuerpo, tokenAdministrativo);
      assert.strictEqual(respuesta.statusCode, 403, `${metodo} ${ruta} → ${respuesta.statusCode}`);
    }
  });
});
