const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { describe, test } = require('node:test');
const {
  RUTA_IMAGENES,
  armarCorreoNovedades,
  cargarNovedades,
  enviarNovedades,
} = require('../src/utils/enviarNovedades');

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
