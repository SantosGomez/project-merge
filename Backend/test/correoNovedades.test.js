const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { describe, test, before, after } = require('node:test');
const {
  RUTA_IMAGENES,
  armarCorreoNovedades,
  cargarDestinatarios,
  cargarNovedades,
  enviarNovedades,
  enviarNovedadesPorPermisos,
  planDeEnvio,
  sesionDeDetalle,
} = require('../src/utils/enviarNovedades');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');

/**
 * Correo de novedades (versión 2.1.0 en adelante): se arma con el mismo catálogo que el popup
 * (`Seguimiento-proyectos/src/utils/novedades.js`) y solo se envía a los destinatarios que se le indican.
 * No necesita base de datos ni SMTP: el transportador se inyecta.
 */

const LISTA_FALSA = [
  {
    version: '9.9.9',
    fecha: '2026-12-31',
    titulo: 'Versión <b>de prueba</b>',
    items: [
      { modulo: 'general', titulo: 'Algo <script>alert(1)</script>', descripcion: 'Texto con "comillas" & más' },
      { modulo: 'seguimiento', seccion: 'proyectos', titulo: 'Con imagen', descripcion: 'd', imagenes: ['x.png'] },
    ],
  },
];

function transportadorFalso() {
  const enviados = [];
  return { enviados, sendMail: async (opciones) => enviados.push(opciones) };
}

describe('catálogo real', () => {
  test('toda imagen que cita una novedad existe en assets/novedades/<versión>/', async () => {
    const { NOVEDADES } = await cargarNovedades();
    let citadas = 0;
    for (const version of NOVEDADES) {
      for (const item of version.items) {
        for (const imagen of item.imagenes ?? []) {
          citadas += 1;
          assert.ok(
            fs.existsSync(path.join(RUTA_IMAGENES, version.version, imagen)),
            `falta ${version.version}/${imagen}`
          );
        }
      }
    }
    assert.ok(citadas > 0, 'el correo de la versión actual lleva capturas');
  });
});

describe('armarCorreoNovedades', () => {
  test('la versión real lleva asunto con versión, todas sus novedades, capturas incrustadas y texto plano', async () => {
    const { NOVEDADES } = await cargarNovedades();
    const actual = NOVEDADES[0];
    const correo = await armarCorreoNovedades({ version: actual.version });

    assert.match(correo.asunto, new RegExp(`Delgrow Flow ${actual.version.replace(/\./g, '\\.')}`));
    for (const item of actual.items) {
      assert.ok(correo.html.includes(item.titulo), `html sin «${item.titulo}»`);
      assert.ok(correo.texto.includes(item.titulo), `texto sin «${item.titulo}»`);
    }
    const cids = [...correo.html.matchAll(/src="cid:([^"]+)"/g)].map((m) => m[1]);
    const conImagenes = actual.items.flatMap((i) => i.imagenes ?? []).length;
    assert.strictEqual(cids.filter((c) => c !== 'delgrow-isotipo').length, conImagenes);
    for (const cid of cids) {
      assert.ok(correo.adjuntos.some((a) => a.cid === cid), `sin adjunto para cid:${cid}`);
    }
  });

  test('escapa el HTML de los textos del catálogo', async () => {
    const correo = await armarCorreoNovedades({ version: '9.9.9', novedades: LISTA_FALSA, sinImagenes: true });
    assert.ok(!correo.html.includes('<script>'));
    assert.ok(!correo.html.includes('<b>de prueba</b>'));
    assert.ok(correo.html.includes('&lt;script&gt;'));
    assert.ok(correo.html.includes('&quot;comillas&quot; &amp; más'));
  });

  test('agrupa por módulo con «Para todos» primero', async () => {
    const correo = await armarCorreoNovedades({ version: '9.9.9', novedades: LISTA_FALSA, sinImagenes: true });
    const iGeneral = correo.html.indexOf('Para todos');
    const iSeguimiento = correo.html.indexOf('Seguimiento contable');
    assert.ok(iGeneral > -1 && iSeguimiento > iGeneral);
  });

  test('una versión que no existe en el catálogo lanza un error claro', async () => {
    await assert.rejects(() => armarCorreoNovedades({ version: '0.0.1' }), /no está en el catálogo/);
  });

  test('el botón solo aparece si hay enlace', async () => {
    const sin = await armarCorreoNovedades({ version: '9.9.9', novedades: LISTA_FALSA, sinImagenes: true });
    assert.ok(!sin.html.includes('Abrir Delgrow Flow'));
    const con = await armarCorreoNovedades({
      version: '9.9.9',
      novedades: LISTA_FALSA,
      sinImagenes: true,
      enlace: 'https://flow.ejemplo.com/#/modulos',
    });
    assert.ok(con.html.includes('Abrir Delgrow Flow'));
    assert.ok(con.html.includes('https://flow.ejemplo.com/#/modulos'));
  });
});

describe('enviarNovedades', () => {
  const PARA = ['uno@ejemplo.com', 'dos@ejemplo.com'];

  test('envía un correo a cada destinatario indicado y a nadie más', async () => {
    const transportador = transportadorFalso();
    const r = await enviarNovedades({
      version: '9.9.9',
      novedades: LISTA_FALSA,
      sinImagenes: true,
      para: PARA,
      transportador,
      remitente: 'Delgrow Flow <avisos@ejemplo.com>',
    });
    assert.deepStrictEqual(r, { enviados: 2, fallidos: [] });
    assert.deepStrictEqual(
      transportador.enviados.map((m) => m.to),
      PARA
    );
    assert.ok(transportador.enviados.every((m) => m.from === 'Delgrow Flow <avisos@ejemplo.com>'));
    assert.ok(transportador.enviados.every((m) => m.subject.includes('9.9.9') && m.html && m.text));
  });

  test('sin destinatarios no envía: nunca hay lista por omisión', async () => {
    const transportador = transportadorFalso();
    for (const para of [undefined, [], '', [''], null]) {
      await assert.rejects(
        () => enviarNovedades({ version: '9.9.9', novedades: LISTA_FALSA, sinImagenes: true, para, transportador }),
        /destinatario/
      );
    }
    assert.strictEqual(transportador.enviados.length, 0);
  });

  test('un correo mal escrito se rechaza antes de enviar nada', async () => {
    const transportador = transportadorFalso();
    await assert.rejects(
      () =>
        enviarNovedades({
          version: '9.9.9',
          novedades: LISTA_FALSA,
          sinImagenes: true,
          para: ['uno@ejemplo.com', 'sin-arroba'],
          transportador,
        }),
      /sin-arroba/
    );
    assert.strictEqual(transportador.enviados.length, 0);
  });

  test('quita repetidos sin distinguir mayúsculas', async () => {
    const transportador = transportadorFalso();
    const r = await enviarNovedades({
      version: '9.9.9',
      novedades: LISTA_FALSA,
      sinImagenes: true,
      para: ['Uno@Ejemplo.com', 'uno@ejemplo.com', ' uno@ejemplo.com '],
      transportador,
    });
    assert.strictEqual(r.enviados, 1);
  });

  test('si falla un envío lo reporta y sigue con los demás', async () => {
    const enviados = [];
    const transportador = {
      sendMail: async (o) => {
        if (o.to === 'dos@ejemplo.com') throw new Error('rechazado');
        enviados.push(o.to);
      },
    };
    const r = await enviarNovedades({
      version: '9.9.9',
      novedades: LISTA_FALSA,
      sinImagenes: true,
      para: ['uno@ejemplo.com', 'dos@ejemplo.com', 'tres@ejemplo.com'],
      transportador,
    });
    assert.strictEqual(r.enviados, 2);
    assert.deepStrictEqual(
      r.fallidos.map((f) => f.correo),
      ['dos@ejemplo.com']
    );
    assert.deepStrictEqual(enviados, ['uno@ejemplo.com', 'tres@ejemplo.com']);
  });
});

// ---- Envío a todas las cuentas, con el contenido de cada persona (como el popup de la app) ----

const LISTA_ROLES = [
  {
    version: '9.9.9',
    fecha: '2026-12-31',
    titulo: 'Versión de roles',
    items: [
      { modulo: 'general', titulo: 'Novedad para todos', descripcion: 'd' },
      { modulo: 'seguimiento', seccion: 'proyectos', titulo: 'Solo con Proyectos', descripcion: 'd' },
      { modulo: 'seguimiento', titulo: 'De Seguimiento', descripcion: 'd' },
      { modulo: 'documentos', titulo: 'De Documentos', descripcion: 'd' },
    ],
  },
];

const SESION_ADMIN = {
  modulos: [{ modulo: 'seguimiento' }, { modulo: 'documentos' }],
  permisos: { seguimiento: { proyectos: 'edicion' }, documentos: {} },
};
const SESION_CONTADOR = { modulos: [{ modulo: 'seguimiento' }], permisos: { seguimiento: { proyectos: 'sin_acceso' } } };
const SESION_SIN_MODULOS = { modulos: [], permisos: {} };

const cuenta = (id, correo, rol, sesion) => ({ id, nombre: `Persona ${id}`, correo, rol, sesion });

describe('contenido según la sesión de cada persona', () => {
  test('sesionDeDetalle deja solo los módulos con acceso y los niveles efectivos por sección', () => {
    const sesion = sesionDeDetalle([
      { modulo: 'seguimiento', rol: 'contador', tieneAcceso: true, secciones: [{ seccion: 'proyectos', nivel: 'sin_acceso' }, { seccion: 'honorarios', nivel: 'edicion' }] },
      { modulo: 'documentos', rol: null, tieneAcceso: false, secciones: [{ seccion: 'recepcion', nivel: 'sin_acceso' }] },
    ]);
    assert.deepStrictEqual(sesion.modulos, [{ modulo: 'seguimiento', rol: 'contador' }]);
    assert.deepStrictEqual(sesion.permisos, {
      seguimiento: { proyectos: 'sin_acceso', honorarios: 'edicion' },
      documentos: { recepcion: 'sin_acceso' },
    });
  });

  test('con sesión, el correo trae solo lo que le toca (y solo sus capturas)', async () => {
    const contador = await armarCorreoNovedades({ version: '9.9.9', novedades: LISTA_ROLES, sesion: SESION_CONTADOR });
    assert.ok(contador.html.includes('Novedad para todos'));
    assert.ok(contador.html.includes('De Seguimiento'));
    assert.ok(!contador.html.includes('Solo con Proyectos'), 'sin la sección no ve ese ítem');
    assert.ok(!contador.html.includes('De Documentos'), 'sin el módulo no ve ese ítem');
    assert.ok(!contador.texto.includes('De Documentos'));

    const admin = await armarCorreoNovedades({ version: '9.9.9', novedades: LISTA_ROLES, sesion: SESION_ADMIN });
    for (const titulo of ['Novedad para todos', 'Solo con Proyectos', 'De Seguimiento', 'De Documentos']) {
      assert.ok(admin.html.includes(titulo), titulo);
    }
  });

  test('si nada de la versión le toca, no hay correo para esa persona (null)', async () => {
    const soloSeguimiento = [{ ...LISTA_ROLES[0], items: [LISTA_ROLES[0].items[2]] }];
    const correo = await armarCorreoNovedades({ version: '9.9.9', novedades: soloSeguimiento, sesion: SESION_SIN_MODULOS });
    assert.strictEqual(correo, null);
  });

  test('las capturas que se adjuntan son solo las de los ítems visibles', async () => {
    const conImagen = [
      { ...LISTA_ROLES[0], items: [{ modulo: 'general', titulo: 'A', descripcion: 'd', imagenes: ['popup-escritorio.png'] }, { modulo: 'documentos', titulo: 'B', descripcion: 'd', imagenes: ['popup-celular.png'] }] },
    ];
    // La 2.1.0 es la versión con capturas en assets/novedades/.
    const real = '2.1.0';
    const lista = [{ ...conImagen[0], version: real }];
    const correo = await armarCorreoNovedades({ version: real, novedades: lista, sesion: SESION_SIN_MODULOS });
    const nombres = correo.adjuntos.map((a) => a.filename);
    assert.ok(nombres.includes('popup-escritorio.png'));
    assert.ok(!nombres.includes('popup-celular.png'), 'la de Documentos no se adjunta a quien no la ve');
  });
});

describe('planDeEnvio', () => {
  const personas = [
    cuenta(1, 'Admin@Ejemplo.com', 'administrador', SESION_ADMIN),
    cuenta(2, 'cont@ejemplo.com', 'contador', SESION_CONTADOR),
    cuenta(3, 'cont2@ejemplo.com', 'contador', SESION_CONTADOR),
    cuenta(4, 'sinformato', 'auxiliar', SESION_CONTADOR),
    cuenta(5, 'ya@ejemplo.com', 'contador', SESION_CONTADOR),
  ];

  test('cuenta por rol y por contenido, aparta correos inválidos y los excluidos (sin distinguir mayúsculas)', async () => {
    const plan = await planDeEnvio({ version: '9.9.9', novedades: LISTA_ROLES, destinatarios: personas, excluir: [' YA@ejemplo.com '] });
    assert.strictEqual(plan.envios.length, 3);
    assert.deepStrictEqual(plan.porRol, { administrador: 1, contador: 2 });
    assert.deepStrictEqual(plan.invalidos.map((c) => c.correo), ['sinformato']);
    assert.deepStrictEqual(plan.excluidos, ['ya@ejemplo.com']);
    assert.strictEqual(plan.porContenido.length, 2, 'administrador y contador ven cosas distintas');
    assert.deepStrictEqual(plan.porContenido.map((c) => c.cantidad).sort(), [1, 2]);
  });

  test('excluirRoles deja fuera a todas las cuentas de ese rol y lo informa', async () => {
    const plan = await planDeEnvio({
      version: '9.9.9',
      novedades: LISTA_ROLES,
      destinatarios: [...personas, cuenta(6, 'sis@ejemplo.com', 'usuarios_de_sistema', SESION_ADMIN)],
      excluirRoles: ['usuarios_de_sistema', ' Auxiliar '],
    });
    assert.ok(!plan.envios.some((e) => e.destinatario.rol === 'usuarios_de_sistema' || e.destinatario.rol === 'auxiliar'));
    assert.deepStrictEqual(plan.porRol, { administrador: 1, contador: 3 });
    assert.deepStrictEqual(plan.rolesExcluidos, { usuarios_de_sistema: 1, auxiliar: 1 });
  });

  test('quien no tiene nada que ver va en «sin novedades» y no en los envíos', async () => {
    const soloSeguimiento = [{ ...LISTA_ROLES[0], items: [LISTA_ROLES[0].items[2]] }];
    const plan = await planDeEnvio({
      version: '9.9.9',
      novedades: soloSeguimiento,
      destinatarios: [cuenta(1, 'a@ejemplo.com', 'administrador', SESION_ADMIN), cuenta(2, 'b@ejemplo.com', 'sistema', SESION_SIN_MODULOS)],
    });
    assert.deepStrictEqual(plan.envios.map((e) => e.destinatario.correo), ['a@ejemplo.com']);
    assert.deepStrictEqual(plan.sinNovedades, ['b@ejemplo.com']);
  });

  test('repite un correo solo una vez aunque dos cuentas lo compartan', async () => {
    const plan = await planDeEnvio({
      version: '9.9.9',
      novedades: LISTA_ROLES,
      destinatarios: [cuenta(1, 'mismo@ejemplo.com', 'contador', SESION_CONTADOR), cuenta(2, 'MISMO@ejemplo.com', 'contador', SESION_CONTADOR)],
    });
    assert.strictEqual(plan.envios.length, 1);
  });
});

describe('enviarNovedadesPorPermisos', () => {
  const personas = [
    cuenta(1, 'admin@ejemplo.com', 'administrador', SESION_ADMIN),
    cuenta(2, 'cont@ejemplo.com', 'contador', SESION_CONTADOR),
    cuenta(3, 'cont2@ejemplo.com', 'contador', SESION_CONTADOR),
    cuenta(4, 'ya@ejemplo.com', 'contador', SESION_CONTADOR),
  ];

  test('manda un correo por persona, cada uno a una sola dirección y con su contenido; los excluidos no reciben', async () => {
    const transportador = transportadorFalso();
    const r = await enviarNovedadesPorPermisos({
      version: '9.9.9',
      novedades: LISTA_ROLES,
      destinatarios: personas,
      excluir: ['ya@ejemplo.com'],
      transportador,
      remitente: 'no-responder@ejemplo.com',
      pausaMs: 0,
    });
    assert.strictEqual(r.enviados, 3);
    assert.deepStrictEqual(transportador.enviados.map((m) => m.to).sort(), ['admin@ejemplo.com', 'cont2@ejemplo.com', 'cont@ejemplo.com']);
    for (const m of transportador.enviados) {
      assert.ok(!String(m.to).includes(','), 'nunca varias direcciones juntas');
      assert.strictEqual(m.from, 'no-responder@ejemplo.com');
      assert.strictEqual(m.html.includes('Solo con Proyectos'), m.to === 'admin@ejemplo.com');
    }
  });

  test('un fallo con una persona no detiene a las demás y queda reportado', async () => {
    const enviados = [];
    const transportador = {
      sendMail: async (m) => {
        if (m.to === 'cont@ejemplo.com') throw new Error('buzón lleno');
        enviados.push(m.to);
      },
    };
    const r = await enviarNovedadesPorPermisos({ version: '9.9.9', novedades: LISTA_ROLES, destinatarios: personas, transportador, pausaMs: 0 });
    assert.strictEqual(r.enviados, 3);
    assert.deepStrictEqual(r.fallidos, [{ correo: 'cont@ejemplo.com', motivo: 'buzón lleno' }]);
    assert.ok(enviados.includes('admin@ejemplo.com'));
  });
});

describe('cargarDestinatarios (base de datos)', () => {
  const VARIABLE = 'PROYECTOS_ESPECIALES_HABILITADOS';
  let original;
  const cuentas = {};

  before(async () => {
    original = process.env[VARIABLE];
    await prepararBaseDeDatos();
    cuentas.administrador = await crearUsuarioDePrueba('administrador');
    cuentas.contador = await crearUsuarioDePrueba('contador');
    cuentas.sistema = await crearUsuarioDePrueba('usuarios_de_sistema');
  });
  after(async () => {
    if (original === undefined) delete process.env[VARIABLE];
    else process.env[VARIABLE] = original;
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test('por omisión deja fuera las cuentas zz_test_', async () => {
    const { destinatarios } = await cargarDestinatarios();
    const ids = destinatarios.map((d) => d.id);
    for (const c of Object.values(cuentas)) assert.ok(!ids.includes(c.id), `${c.nombre} no debe salir`);
  });

  test('trae cada cuenta con su rol y los permisos reales que se le calculan', async () => {
    process.env[VARIABLE] = 'false';
    const { destinatarios } = await cargarDestinatarios({ incluirPruebas: true });
    const por = (id) => destinatarios.find((d) => d.id === id);
    const admin = por(cuentas.administrador.id);
    assert.strictEqual(admin.rol, 'administrador');
    assert.strictEqual(admin.correo, cuentas.administrador.correo);
    assert.ok(admin.sesion.modulos.some((m) => m.modulo === 'seguimiento'));
    assert.strictEqual(admin.sesion.permisos.seguimiento.honorarios, 'edicion');
    assert.ok(!('proyectos' in admin.sesion.permisos.seguimiento), 'apagado: la sección no existe para nadie');
    const contador = por(cuentas.contador.id);
    assert.strictEqual(contador.sesion.permisos.seguimiento.honorarios, 'sin_acceso');
  });

  test('con el catálogo real y «Proyectos especiales» apagado, ningún correo lo anuncia', async () => {
    process.env[VARIABLE] = 'false';
    const { destinatarios } = await cargarDestinatarios({ incluirPruebas: true });
    const propios = destinatarios.filter((d) => Object.values(cuentas).some((c) => c.id === d.id));
    // La 2.1.0 es la versión que trae «Proyectos especiales» en el catálogo.
    const transportador = transportadorFalso();
    const r = await enviarNovedadesPorPermisos({ version: '2.1.0', destinatarios: propios, transportador, pausaMs: 0 });
    assert.ok(r.enviados >= 1);
    for (const m of transportador.enviados) {
      assert.ok(m.html.includes('Aviso de novedades'), 'todos reciben la novedad general');
      // El ítem (título y descripción), no el título de la versión, que es texto aparte del catálogo.
      assert.ok(!m.html.includes('registra las horas de cada proyecto'), `«${m.to}» no debe recibir lo de proyectos`);
      assert.ok(!m.text.includes('registra las horas de cada proyecto'));
    }
  });
});
