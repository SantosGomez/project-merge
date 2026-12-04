const test = require('node:test');
const assert = require('node:assert/strict');

const UserModel = require('../src/models/UserModel');
const {
  armarUrlEnlace,
  avisarPorCorreo,
  configurarCorreoPrueba,
  enviarCorreoExterno,
  escaparHtml,
  leerConfiguracionSmtp,
} = require('../src/utils/correo');

/**
 * Ejecuta una función con variables SMTP temporales y restaura las originales al terminar.
 * @param {Record<string, string|undefined>} vars - Variables a fijar.
 * @param {Function} fn - Función a ejecutar.
 */
async function conVariablesSmtp(vars, fn) {
  const claves = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];
  const respaldo = {};
  for (const clave of claves) {
    respaldo[clave] = process.env[clave];
    if (vars[clave] === undefined) delete process.env[clave];
    else process.env[clave] = vars[clave];
  }
  try {
    return await fn();
  } finally {
    for (const clave of claves) {
      if (respaldo[clave] === undefined) delete process.env[clave];
      else process.env[clave] = respaldo[clave];
    }
  }
}

test('leerConfiguracionSmtp devuelve null si falta SMTP_HOST', async () => {
  await conVariablesSmtp({ SMTP_HOST: undefined }, () => {
    assert.equal(leerConfiguracionSmtp(), null);
  });
});

test('leerConfiguracionSmtp arma la configuración local de Mailpit sin auth', async () => {
  await conVariablesSmtp({ SMTP_HOST: 'localhost', SMTP_PORT: '1025' }, () => {
    const config = leerConfiguracionSmtp();
    assert.deepEqual(config, {
      host: 'localhost',
      port: 1025,
      secure: false,
      from: 'Seguimiento de Proyectos <no-responder@delgrow.local>',
    });
  });
});

test('leerConfiguracionSmtp incluye auth y secure cuando se configuran credenciales', async () => {
  await conVariablesSmtp(
    {
      SMTP_HOST: 'smtp.delgrow.mx',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'avisos@delgrow.mx',
      SMTP_PASS: 'clave-demo',
      SMTP_FROM: 'DelGrow <avisos@delgrow.mx>',
    },
    () => {
      const config = leerConfiguracionSmtp();
      assert.deepEqual(config, {
        host: 'smtp.delgrow.mx',
        port: 465,
        secure: true,
        from: 'DelGrow <avisos@delgrow.mx>',
        auth: { user: 'avisos@delgrow.mx', pass: 'clave-demo' },
      });
    }
  );
});

test('escaparHtml neutraliza etiquetas y comillas', () => {
  assert.equal(
    escaparHtml('<script>"hola" & \'adiós\'</script>'),
    '&lt;script&gt;&quot;hola&quot; &amp; &#39;adiós&#39;&lt;/script&gt;'
  );
});

test('avisarPorCorreo omite el envío en entorno de pruebas si no hay transportador inyectado', async () => {
  const resultado = await avisarPorCorreo({
    usuarioIds: [1],
    asunto: 'Prueba',
    texto: 'Mensaje',
  });
  assert.deepEqual(resultado, { enviados: 0, motivo: 'entorno_pruebas' });
});

test('avisarPorCorreo envía texto y HTML escapado a destinatarios con correo válido', async () => {
  const enviados = [];
  const restaurar = configurarCorreoPrueba(
    {
      async sendMail(opciones) {
        enviados.push(opciones);
      },
    },
    async () => [
      { id: 1, nombre: 'Ana <Admin>', correo: 'ana@delgrow.local' },
      { id: 2, nombre: 'Sin Correo', correo: '' },
    ]
  );

  try {
    const resultado = await avisarPorCorreo({
      usuarioIds: [1, 2],
      asunto: 'Nuevo caso asignado: ACME',
      texto: 'Se asignó <ACME>',
    });
    assert.deepEqual(resultado, { enviados: 1 });
    assert.equal(enviados.length, 1);
    assert.equal(enviados[0].to, 'ana@delgrow.local');
    assert.equal(enviados[0].subject, 'Nuevo caso asignado: ACME');
    assert.match(enviados[0].text, /Hola, Ana <Admin>:/);
    assert.match(enviados[0].html, /Ana &lt;Admin&gt;/);
    assert.match(enviados[0].html, /Se asignó &lt;ACME&gt;/);
  } finally {
    restaurar();
  }
});

test('avisarPorCorreo no lanza error si falla sendMail y cuenta solo los exitosos', async () => {
  let intentos = 0;
  const restaurar = configurarCorreoPrueba(
    {
      async sendMail() {
        intentos += 1;
        if (intentos === 1) throw new Error('SMTP caído');
      },
    },
    async () => [
      { id: 1, nombre: 'Uno', correo: 'uno@delgrow.local' },
      { id: 2, nombre: 'Dos', correo: 'dos@delgrow.local' },
    ]
  );

  try {
    const resultado = await avisarPorCorreo({
      usuarioIds: [1, 2],
      asunto: 'Aviso',
      texto: 'Contenido',
    });
    assert.deepEqual(resultado, { enviados: 1 });
  } finally {
    restaurar();
  }
});

test('UserModel.findCorreosByIds devuelve arreglo vacío con ids vacíos o inválidos', async () => {
  assert.deepEqual(await UserModel.findCorreosByIds([]), []);
  assert.deepEqual(await UserModel.findCorreosByIds([null, 'abc', -1, 0]), []);
});

test('armarUrlEnlace arma la URL completa con APP_URL y omite rutas inválidas', async () => {
  const prev = process.env.APP_URL;
  try {
    process.env.APP_URL = 'http://localhost:9012/';
    assert.equal(armarUrlEnlace('/juntas?juntaId=15'), 'http://localhost:9012/#/juntas?juntaId=15');
    assert.equal(armarUrlEnlace('juntas'), '');
    delete process.env.APP_URL;
    assert.equal(armarUrlEnlace('/juntas?juntaId=15'), '');
  } finally {
    if (prev === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prev;
  }
});

test('avisarPorCorreo incluye categoría, detalles y botón con enlace cuando hay APP_URL', async () => {
  const prev = process.env.APP_URL;
  process.env.APP_URL = 'http://localhost:9012';
  const enviados = [];
  const restaurar = configurarCorreoPrueba(
    {
      async sendMail(opciones) {
        enviados.push(opciones);
      },
    },
    async () => [{ id: 1, nombre: 'Santos', correo: 'santos@delgrow.local' }]
  );

  try {
    const resultado = await avisarPorCorreo({
      usuarioIds: [1],
      asunto: 'Nueva junta: Revisión mensual',
      categoria: 'Mi Calendario',
      texto: 'Ana te invitó a la junta «Revisión mensual».',
      detalles: [
        { etiqueta: 'Junta', valor: 'Revisión mensual' },
        { etiqueta: 'Modalidad', valor: 'Virtual' },
      ],
      ruta: '/juntas?juntaId=42',
      textoBoton: 'Ver junta',
    });
    assert.deepEqual(resultado, { enviados: 1 });
    assert.match(enviados[0].text, /Mi Calendario/);
    assert.match(enviados[0].text, /Ver junta: http:\/\/localhost:9012\/#\/juntas\?juntaId=42/);
    assert.match(enviados[0].html, /Revisión mensual/);
    assert.match(enviados[0].html, /href="http:\/\/localhost:9012\/#\/juntas\?juntaId=42"/);
    assert.match(enviados[0].html, />Ver junta</);
    assert.match(enviados[0].html, /cid:delgrow-isotipo/);
    assert.equal(enviados[0].attachments?.[0]?.cid, 'delgrow-isotipo');
  } finally {
    restaurar();
    if (prev === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prev;
  }
});

test('enviarCorreoExterno omite el envío en entorno de pruebas si no hay transportador', async () => {
  const resultado = await enviarCorreoExterno({
    para: 'cliente@ejemplo.com',
    nombre: 'ACME SA',
    asunto: 'Recibimos tu documentación',
    texto: 'Confirmamos tu recepción.',
  });
  assert.deepEqual(resultado, { enviados: 0, motivo: 'entorno_pruebas' });
});

test('enviarCorreoExterno omite el envío si falta correo válido', async () => {
  const enviados = [];
  const restaurar = configurarCorreoPrueba({
    async sendMail(opciones) {
      enviados.push(opciones);
    },
  });
  try {
    const resultado = await enviarCorreoExterno({
      para: '',
      nombre: 'ACME SA',
      asunto: 'Prueba',
      texto: 'Mensaje',
    });
    assert.deepEqual(resultado, { enviados: 0, motivo: 'sin_destinatario' });
    assert.equal(enviados.length, 0);
  } finally {
    restaurar();
  }
});

test('enviarCorreoExterno envía sin botón ni enlace a la app y con pie para externos', async () => {
  const prev = process.env.APP_URL;
  process.env.APP_URL = 'http://localhost:9012';
  const enviados = [];
  const restaurar = configurarCorreoPrueba({
    async sendMail(opciones) {
      enviados.push(opciones);
    },
  });
  try {
    const resultado = await enviarCorreoExterno({
      para: 'cliente@ejemplo.com',
      nombre: 'ACME SA',
      asunto: 'Recibimos tu documentación',
      categoria: 'Documentos',
      texto: 'Confirmamos la recepción de tu documentación.',
      detalles: [{ etiqueta: 'Folio', valor: 'DCA-2026-0010' }],
    });
    assert.deepEqual(resultado, { enviados: 1 });
    assert.equal(enviados.length, 1);
    assert.equal(enviados[0].to, 'cliente@ejemplo.com');
    assert.match(enviados[0].text, /Hola, ACME SA:/);
    assert.match(enviados[0].text, /Folio: DCA-2026-0010/);
    assert.match(enviados[0].text, /comunícate con el despacho/);
    assert.match(enviados[0].html, /Este correo se envió automáticamente; para cualquier duda comunícate con el despacho\./);
    assert.equal(enviados[0].html.includes('http://localhost:9012'), false);
    assert.equal(enviados[0].text.includes('http://localhost:9012'), false);
    assert.equal(enviados[0].html.includes('<a '), false);
  } finally {
    restaurar();
    if (prev === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prev;
  }
});

test('enviarCorreoExterno incluye adjuntos cuando se proporcionan', async () => {
  const enviados = [];
  const restaurar = configurarCorreoPrueba({
    async sendMail(opciones) {
      enviados.push(opciones);
    },
  });
  try {
    const pdf = Buffer.from('%PDF-1.4 prueba');
    const resultado = await enviarCorreoExterno({
      para: 'cliente@ejemplo.com',
      nombre: 'ACME SA',
      asunto: 'Recibimos tu documentación',
      texto: 'Confirmamos.',
      adjuntos: [{ filename: 'acuse-DCA-2026-0010.pdf', content: pdf, contentType: 'application/pdf' }],
    });
    assert.deepEqual(resultado, { enviados: 1 });
    assert.ok(enviados[0].attachments.some((a) => a.filename === 'acuse-DCA-2026-0010.pdf'));
  } finally {
    restaurar();
  }
});

test('enviarCorreoExterno no lanza error si sendMail falla', async () => {
  const restaurar = configurarCorreoPrueba({
    async sendMail() {
      throw new Error('SMTP caído');
    },
  });
  try {
    const resultado = await enviarCorreoExterno({
      para: 'cliente@ejemplo.com',
      nombre: 'ACME SA',
      asunto: 'Prueba',
      texto: 'Mensaje',
    });
    assert.deepEqual(resultado, { enviados: 0, motivo: 'error' });
  } finally {
    restaurar();
  }
});
