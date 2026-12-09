const assert = require("node:assert");
const { describe, test, before, after } = require("node:test");
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require("../soporte-pruebas/bd");
const {
  iniciarServidor,
  peticion,
  iniciarSesion,
} = require("../soporte-pruebas/http");
const { query } = require("../src/config/db");
const { seccionesDe, nivelPorOmision } = require("../src/config/permisos");

/**
 * Interruptor de acceso a Seguimiento (rebanada 101): apagarlo deja todas sus secciones en sin_acceso por
 * excepción (sin tocar `usuarios.rol`), encenderlo quita esas excepciones. Usa el PUT de permisos de siempre.
 * Requiere MariaDB. Solo crea y borra datos `zz_test_`.
 */

let servidor;
const tokens = {};
const cuentas = {};
const SECCIONES = seccionesDe("seguimiento");

const pedir = (quien, metodo, ruta, cuerpo) =>
  peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const permisosDe = (id) => `/ajustes/usuarios/${id}/permisos`;
const seguimientoDe = (cuerpo) =>
  cuerpo.modulos.find((m) => m.modulo === "seguimiento");
const apagar = (rol) => ({
  modulos: [
    {
      modulo: "seguimiento",
      secciones: SECCIONES.map((seccion) => ({ seccion, nivel: "sin_acceso" })),
    },
  ],
  rol,
});
const encender = (rol) => ({
  modulos: [
    {
      modulo: "seguimiento",
      secciones: SECCIONES.map((seccion) => ({
        seccion,
        nivel: nivelPorOmision("seguimiento", rol, seccion),
      })),
    },
  ],
});

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  for (const rol of [
    "administrador",
    "contador",
    "auxiliar",
    "recepcionista",
    "administrativo",
    "usuarios_de_sistema",
  ]) {
    cuentas[rol] = await crearUsuarioDePrueba(rol);
    tokens[rol] = await iniciarSesion(
      servidor.puerto,
      cuentas[rol].correo,
      cuentas[rol].password,
    );
  }
});

after(async () => {
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe("interruptor de acceso a Seguimiento", () => {
  for (const rol of [
    "contador",
    "auxiliar",
    "recepcionista",
    "administrativo",
  ]) {
    test(`${rol}: apagar deja todas las secciones en sin_acceso, apaga tieneAcceso y no cambia el rol general`, async () => {
      const id = cuentas[rol].id;
      const antes = await pedir("administrador", "GET", permisosDe(id));
      assert.strictEqual(seguimientoDe(antes.body).tieneAcceso, true);

      const put = await pedir(
        "administrador",
        "PUT",
        permisosDe(id),
        apagar(rol),
      );
      assert.strictEqual(put.statusCode, 200, JSON.stringify(put.body));
      const seg = seguimientoDe(put.body);
      assert.strictEqual(seg.tieneAcceso, false);
      assert.strictEqual(seg.rol, rol);
      for (const s of seg.secciones) {
        assert.strictEqual(s.nivel, "sin_acceso", s.seccion);
        assert.strictEqual(
          s.nivelDelRol,
          nivelPorOmision("seguimiento", rol, s.seccion),
          s.seccion,
        );
      }
      const [fila] = await query("SELECT rol FROM usuarios WHERE id = ?", [id]);
      assert.strictEqual(fila.rol, rol);
    });

    test(`${rol}: encender quita las excepciones y vuelve al nivel del rol`, async () => {
      const id = cuentas[rol].id;
      const put = await pedir(
        "administrador",
        "PUT",
        permisosDe(id),
        encender(rol),
      );
      assert.strictEqual(put.statusCode, 200, JSON.stringify(put.body));
      const seg = seguimientoDe(put.body);
      assert.strictEqual(seg.tieneAcceso, true);
      for (const s of seg.secciones) {
        assert.strictEqual(s.nivel, s.nivelDelRol, s.seccion);
        assert.strictEqual(s.personalizado, false, s.seccion);
      }
      const filas = await query(
        "SELECT seccion FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'seguimiento'",
        [id],
      );
      assert.strictEqual(filas.length, 0);
    });
  }

  test("con Seguimiento apagado la cuenta queda fuera de sus rutas y conserva Documentos", async () => {
    const id = cuentas.contador.id;
    await query(
      "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'documentos', 'contador') ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
      [id],
    );
    assert.strictEqual(
      (await pedir("contador", "GET", "/auditorias")).statusCode,
      200,
    );
    assert.notStrictEqual(
      (await pedir("contador", "GET", "/juntas")).statusCode,
      403,
    );

    const put = await pedir(
      "administrador",
      "PUT",
      permisosDe(id),
      apagar("contador"),
    );
    assert.strictEqual(put.statusCode, 200);
    for (const ruta of ["/auditorias", "/juntas"]) {
      const r = await pedir("contador", "GET", ruta);
      assert.strictEqual(r.statusCode, 403, ruta);
    }
    const documentos = put.body.modulos.find((m) => m.modulo === "documentos");
    assert.strictEqual(documentos.tieneAcceso, true);
    assert.strictEqual(
      documentos.secciones.find((s) => s.seccion === "dashboard").nivel,
      "edicion",
    );

    const perfil = await pedir("contador", "GET", "/auth/perfil");
    assert.ok(
      Object.values(perfil.body.permisos.seguimiento).every(
        (n) => n === "sin_acceso",
      ),
    );
    assert.strictEqual(perfil.body.permisos.documentos.dashboard, "edicion");

    await pedir("administrador", "PUT", permisosDe(id), encender("contador"));
    assert.strictEqual(
      (await pedir("contador", "GET", "/auditorias")).statusCode,
      200,
    );
  });

  test("el directorio de Usuarios ya no lista Seguimiento entre los módulos de una cuenta apagada", async () => {
    const id = cuentas.auxiliar.id;
    await pedir("administrador", "PUT", permisosDe(id), apagar("auxiliar"));
    const r = await pedir("administrador", "GET", "/ajustes/usuarios/permisos");
    const fila = r.body.usuarios.find((u) => u.id === id);
    assert.ok(!fila.modulos.some((m) => m.modulo === "seguimiento"));
    assert.strictEqual(fila.personalizado, true);
    await pedir("administrador", "PUT", permisosDe(id), encender("auxiliar"));
  });

  test("administrador: no se puede apagar (su sección «Modificar clientes» no baja) y sistemas tampoco", async () => {
    for (const rol of ["administrador", "usuarios_de_sistema"]) {
      const id = cuentas[rol].id;
      const r = await pedir(
        rol === "administrador" ? "usuarios_de_sistema" : "administrador",
        "PUT",
        permisosDe(id),
        apagar(rol),
      );
      assert.strictEqual(r.statusCode, 400, rol);
      assert.match(r.body.mensaje, /Modificar clientes/);
      const filas = await query(
        "SELECT seccion FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'seguimiento'",
        [id],
      );
      assert.strictEqual(filas.length, 0, `${rol} no guarda nada a medias`);
    }
  });

  test("nadie cambia sus propios permisos, tampoco apagando Seguimiento", async () => {
    const r = await pedir(
      "administrador",
      "PUT",
      permisosDe(cuentas.administrador.id),
      apagar("administrador"),
    );
    assert.strictEqual(r.statusCode, 403);
  });
});

describe('cuenta sin fila de Seguimiento (solo tiene Documentos)', () => {
  const quitarFila = (id) => query("DELETE FROM usuario_modulos WHERE usuario_id = ? AND modulo = 'seguimiento'", [id]);
  const hayFila = async (id) =>
    (await query("SELECT 1 FROM usuario_modulos WHERE usuario_id = ? AND modulo = 'seguimiento'", [id])).length > 0;

  test('el GET la muestra apagada con el nivel del rol para volver; encenderla crea la fila y entra a su ruta', async () => {
    const cuenta = await crearUsuarioDePrueba('contador');
    const token = await iniciarSesion(servidor.puerto, cuenta.correo, cuenta.password);
    await quitarFila(cuenta.id);

    const antes = seguimientoDe((await pedir('administrador', 'GET', permisosDe(cuenta.id))).body);
    assert.strictEqual(antes.tieneAcceso, false);
    assert.ok(antes.secciones.every((s) => s.nivel === 'sin_acceso' && s.personalizado === false));
    assert.ok(antes.secciones.some((s) => s.nivelDelRol !== 'sin_acceso'));
    assert.strictEqual((await peticion(servidor.puerto, 'GET', '/auditorias', undefined, token)).statusCode, 403);

    const put = await pedir('administrador', 'PUT', permisosDe(cuenta.id), encender('contador'));
    assert.strictEqual(put.statusCode, 200, JSON.stringify(put.body));
    assert.strictEqual(await hayFila(cuenta.id), true);
    const despues = seguimientoDe(put.body);
    assert.strictEqual(despues.tieneAcceso, true);
    assert.ok(despues.secciones.every((s) => s.nivel === s.nivelDelRol));
    const filas = await query("SELECT seccion FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'seguimiento'", [
      cuenta.id,
    ]);
    assert.strictEqual(filas.length, 0);
    const [{ rol }] = await query('SELECT rol FROM usuarios WHERE id = ?', [cuenta.id]);
    assert.strictEqual(rol, 'contador');
    assert.strictEqual((await peticion(servidor.puerto, 'GET', '/auditorias', undefined, token)).statusCode, 200);
  });

  test('apagar una cuenta sin fila no crea nada', async () => {
    const cuenta = await crearUsuarioDePrueba('auxiliar');
    await quitarFila(cuenta.id);
    const put = await pedir('administrador', 'PUT', permisosDe(cuenta.id), apagar('auxiliar'));
    assert.strictEqual(put.statusCode, 200, JSON.stringify(put.body));
    assert.strictEqual(await hayFila(cuenta.id), false);
  });

  test('con un rol general fuera del catálogo da 400 de tres partes y no crea la fila', async () => {
    const cuenta = await crearUsuarioDePrueba('contador');
    await quitarFila(cuenta.id);
    await query("UPDATE usuarios SET rol = '' WHERE id = ?", [cuenta.id]);
    const put = await pedir('administrador', 'PUT', permisosDe(cuenta.id), {
      modulos: [{ modulo: 'seguimiento', rol: 'administrador', secciones: [{ seccion: 'calendario', nivel: 'edicion' }] }],
    });
    assert.strictEqual(put.statusCode, 400);
    assert.match(put.body.mensaje, /sobre/);
    assert.strictEqual(await hayFila(cuenta.id), false);
    await query("UPDATE usuarios SET rol = 'contador' WHERE id = ?", [cuenta.id]);
  });
});
