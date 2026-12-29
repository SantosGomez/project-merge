const assert = require('node:assert');
const { describe, test } = require('node:test');
const {
  NIVELES,
  CATALOGO,
  nivelPorOmision,
  seccionesDe,
  puedeRecibirSeccion,
  nombreSeccionRestringida,
  quienesPuedenRecibir,
} = require('../src/config/permisos');
const { hayAcceso } = require('../src/modulos/documentos/logica/errores.mjs');

/**
 * Catálogo de permisos por sección (rebanada 65a). Sin base de datos.
 * La tabla esperada de Seguimiento sale de `meta.perfil` del router y de la propuesta 65;
 * la de Documentos se compara contra `hayAcceso` (fuente independiente del catálogo).
 */

const ESPERADO_SEGUIMIENTO = {
  resumen_equipo: { administrador: 'edicion' },
  mi_resumen: { contador: 'edicion', auxiliar: 'edicion' },
  mi_trabajo: { contador: 'edicion', auxiliar: 'edicion' },
  auditorias: { administrador: 'edicion', contador: 'edicion' },
  calendario: {
    administrador: 'edicion',
    contador: 'edicion',
    auxiliar: 'edicion',
    recepcionista: 'edicion',
    administrativo: 'edicion',
    usuarios_de_sistema: 'edicion',
  },
  directorio: { recepcionista: 'lectura' },
  honorarios: { administrador: 'edicion', administrativo: 'edicion' },
  // Rebanada 75: por omisión solo quien ya edita clientes hoy; contador y administrativo la reciben por excepción.
  clientes_ajustes: { administrador: 'edicion', usuarios_de_sistema: 'edicion' },
  // Rebanada 100: ningún rol la tiene por omisión; contador y auxiliar la reciben por excepción.
  cartera_clientes: {},
  // Rebanada 104a: administrador y contador la editan por su rol; el auxiliar la recibe por excepción.
  cumplimientos: { administrador: 'edicion', contador: 'edicion' },
  // Rebanada 105: ningún rol la tiene por omisión; solo el contador la recibe por excepción.
  resumen_despacho: {},
  // Rebanada 121: administrador y sistemas por su rol; un contador la recibe por excepción.
  obligaciones_ajustes: { administrador: 'edicion', usuarios_de_sistema: 'edicion' },
  proyectos: { administrador: 'edicion' },
};
const ROLES_SEGUIMIENTO = ['administrador', 'contador', 'auxiliar', 'recepcionista', 'administrativo', 'usuarios_de_sistema'];

describe('catálogo de permisos por sección', () => {
  test('los niveles válidos son sin_acceso, lectura y edicion', () => {
    assert.deepStrictEqual(NIVELES, ['sin_acceso', 'lectura', 'edicion']);
  });

  test('Seguimiento: todos los roles y secciones coinciden con la tabla por omisión', () => {
    assert.deepStrictEqual(seccionesDe('seguimiento'), Object.keys(ESPERADO_SEGUIMIENTO));
    for (const [seccion, porRol] of Object.entries(ESPERADO_SEGUIMIENTO)) {
      for (const rol of ROLES_SEGUIMIENTO) {
        assert.strictEqual(
          nivelPorOmision('seguimiento', rol, seccion),
          porRol[rol] || 'sin_acceso',
          `${seccion} / ${rol}`,
        );
      }
    }
  });

  test('«Modificar clientes (Ajustes)» solo la pueden recibir contador y administrativo (75, 77)', () => {
    for (const rol of ['contador', 'administrativo']) {
      assert.strictEqual(puedeRecibirSeccion('seguimiento', rol, 'clientes_ajustes'), true, rol);
    }
    for (const rol of ['administrador', 'usuarios_de_sistema', 'auxiliar', 'recepcionista']) {
      assert.strictEqual(puedeRecibirSeccion('seguimiento', rol, 'clientes_ajustes'), false, rol);
    }
    assert.strictEqual(nombreSeccionRestringida('clientes_ajustes'), 'Modificar clientes (Ajustes)');
    assert.strictEqual(
      quienesPuedenRecibir('seguimiento', 'clientes_ajustes'),
      'contadores y administrativos',
    );
  });

  test('«Días límite de obligaciones (Ajustes)» solo la puede recibir el contador (121)', () => {
    assert.strictEqual(puedeRecibirSeccion('seguimiento', 'contador', 'obligaciones_ajustes'), true);
    for (const rol of ['administrador', 'usuarios_de_sistema', 'auxiliar', 'recepcionista', 'administrativo']) {
      assert.strictEqual(puedeRecibirSeccion('seguimiento', rol, 'obligaciones_ajustes'), false, rol);
    }
    assert.strictEqual(nombreSeccionRestringida('obligaciones_ajustes'), 'Días límite de obligaciones (Ajustes)');
    assert.strictEqual(quienesPuedenRecibir('seguimiento', 'obligaciones_ajustes'), 'contadores');
  });

  test('«Modificar mi cartera de clientes» solo la pueden recibir contador y auxiliar (100)', () => {
    for (const rol of ['contador', 'auxiliar']) {
      assert.strictEqual(puedeRecibirSeccion('seguimiento', rol, 'cartera_clientes'), true, rol);
    }
    for (const rol of ['administrador', 'usuarios_de_sistema', 'recepcionista', 'administrativo']) {
      assert.strictEqual(puedeRecibirSeccion('seguimiento', rol, 'cartera_clientes'), false, rol);
    }
    assert.strictEqual(nombreSeccionRestringida('cartera_clientes'), 'Modificar mi cartera de clientes');
    assert.strictEqual(quienesPuedenRecibir('seguimiento', 'cartera_clientes'), 'contadores y auxiliares');
  });

  test('«Cumplimientos» la pueden recibir administrador, contador y auxiliar (104a)', () => {
    for (const rol of ['administrador', 'contador', 'auxiliar']) {
      assert.strictEqual(puedeRecibirSeccion('seguimiento', rol, 'cumplimientos'), true, rol);
    }
    for (const rol of ['usuarios_de_sistema', 'recepcionista', 'administrativo']) {
      assert.strictEqual(puedeRecibirSeccion('seguimiento', rol, 'cumplimientos'), false, rol);
    }
    assert.strictEqual(nombreSeccionRestringida('cumplimientos'), 'Cumplimientos');
    assert.strictEqual(quienesPuedenRecibir('seguimiento', 'cumplimientos'), 'administradores, contadores y auxiliares');
  });

  test('«Resumen del despacho» solo la puede recibir el contador y ningún rol la tiene por omisión (105)', () => {
    assert.strictEqual(puedeRecibirSeccion('seguimiento', 'contador', 'resumen_despacho'), true);
    for (const rol of ['administrador', 'auxiliar', 'usuarios_de_sistema', 'recepcionista', 'administrativo']) {
      assert.strictEqual(puedeRecibirSeccion('seguimiento', rol, 'resumen_despacho'), false, rol);
    }
    assert.strictEqual(nombreSeccionRestringida('resumen_despacho'), 'Resumen del despacho');
    assert.strictEqual(quienesPuedenRecibir('seguimiento', 'resumen_despacho'), 'contadores');
  });

  test('«Resumen» de Documentos solo lo puede recibir el administrador (97)', () => {
    assert.strictEqual(puedeRecibirSeccion('documentos', 'administrador', 'resumen'), true);
    for (const rol of ['contador', 'recepcionista', 'practicante', 'sistemas']) {
      assert.strictEqual(puedeRecibirSeccion('documentos', rol, 'resumen'), false, rol);
    }
  });

  test('«Borradores de recepción» no la da ningún rol y solo el contador la puede recibir (132)', () => {
    for (const rol of CATALOGO.documentos.roles) {
      assert.strictEqual(nivelPorOmision('documentos', rol, 'borradores'), 'sin_acceso', rol);
    }
    assert.strictEqual(puedeRecibirSeccion('documentos', 'contador', 'borradores'), true);
    for (const rol of ['administrador', 'recepcionista', 'practicante', 'sistemas']) {
      assert.strictEqual(puedeRecibirSeccion('documentos', rol, 'borradores'), false, rol);
    }
  });

  test('Documentos: el nivel por omisión de cada rol reproduce hayAcceso', () => {
    assert.deepStrictEqual(seccionesDe('documentos'), [
      'recepcion',
      'direccionamiento',
      'dashboard',
      'clientes',
      'seguimiento',
      'resumen',
      'borradores',
    ]);
    const roles = CATALOGO.documentos.roles;
    assert.deepStrictEqual(roles, ['administrador', 'contador', 'recepcionista', 'practicante', 'sistemas']);
    for (const rol of roles) {
      const nombre = rol[0].toUpperCase() + rol.slice(1);
      const ve = (accion) => hayAcceso(nombre, accion);
      const esperado = {
        recepcion: ve('registrar_recepcion') ? 'edicion' : 'sin_acceso',
        direccionamiento: ve('registrar_recepcion') ? 'edicion' : 'sin_acceso',
        dashboard: ve('cambiar_estado') ? 'edicion' : ve('ver_directorio') ? 'lectura' : 'sin_acceso',
        clientes: ve('ver_directorio') ? 'lectura' : 'sin_acceso',
        seguimiento: ve('ver_seguimiento') ? 'lectura' : 'sin_acceso',
      };
      for (const [seccion, nivel] of Object.entries(esperado)) {
        assert.strictEqual(nivelPorOmision('documentos', rol, seccion), nivel, `${seccion} / ${rol}`);
      }
    }
  });

  test('Documentos: el rol sistemas sigue en el módulo pero sin acceso a ninguna sección (rebanada 74)', () => {
    assert.ok(CATALOGO.documentos.roles.includes('sistemas'));
    for (const seccion of seccionesDe('documentos')) {
      assert.strictEqual(nivelPorOmision('documentos', 'sistemas', seccion), 'sin_acceso', seccion);
    }
  });

  test('Monitoreo SAT: el administrador edita; contador, administrativo y auxiliar consultan; los demás sin acceso (105, 186)', () => {
    assert.deepStrictEqual(seccionesDe('sat'), ['monitoreo', 'efirma', 'repse']);
    const esperado = {
      administrador: 'edicion',
      contador: 'lectura',
      administrativo: 'lectura',
      auxiliar: 'lectura',
      recepcionista: 'sin_acceso',
      usuarios_de_sistema: 'sin_acceso',
    };
    for (const [rol, nivel] of Object.entries(esperado)) {
      assert.strictEqual(nivelPorOmision('sat', rol, 'monitoreo'), nivel, rol);
    }
    assert.strictEqual(nivelPorOmision('sat', 'auxiliar', 'efirma'), 'sin_acceso', 'el auxiliar no registra e.firma');
    // 189: REPSE; administrador y contador editan, administrativo y auxiliar consultan.
    const repse = { administrador: 'edicion', contador: 'edicion', administrativo: 'lectura', auxiliar: 'lectura' };
    for (const rol of Object.keys(esperado)) {
      assert.strictEqual(nivelPorOmision('sat', rol, 'repse'), repse[rol] ?? 'sin_acceso', `repse / ${rol}`);
    }
    assert.deepStrictEqual([...CATALOGO.sat.roles].sort(), Object.keys(esperado).sort());
  });

  test('Recursos Humanos: niveles por omisión de rh y empleado (139)', () => {
    assert.deepStrictEqual(seccionesDe('rh'), [
      'mis_solicitudes',
      'aprobaciones',
      'calendario_ausencias',
      'vacaciones_ajustes',
      'reposiciones',
    ]);
    assert.deepStrictEqual(CATALOGO.rh.roles, ['rh', 'empleado']);
    const esperado = {
      rh: {
        mis_solicitudes: 'edicion',
        aprobaciones: 'edicion',
        calendario_ausencias: 'lectura',
        vacaciones_ajustes: 'edicion',
        reposiciones: 'sin_acceso',
      },
      empleado: {
        mis_solicitudes: 'edicion',
        aprobaciones: 'sin_acceso',
        calendario_ausencias: 'lectura',
        vacaciones_ajustes: 'sin_acceso',
        reposiciones: 'sin_acceso',
      },
    };
    for (const [rol, secciones] of Object.entries(esperado)) {
      for (const [seccion, nivel] of Object.entries(secciones)) {
        assert.strictEqual(nivelPorOmision('rh', rol, seccion), nivel, `${rol} / ${seccion}`);
      }
    }
  });

  test('Recursos Humanos: las secciones de gestión solo las puede recibir el rol rh (139)', () => {
    for (const seccion of ['aprobaciones', 'vacaciones_ajustes']) {
      assert.strictEqual(puedeRecibirSeccion('rh', 'rh', seccion), true, seccion);
      assert.strictEqual(puedeRecibirSeccion('rh', 'empleado', seccion), false, seccion);
    }
    for (const seccion of ['mis_solicitudes', 'calendario_ausencias']) {
      assert.strictEqual(puedeRecibirSeccion('rh', 'empleado', seccion), true, seccion);
    }
    // 166: «Confirmar horas repuestas» es para quien no aprueba; el rol rh ya lo hace desde «Aprobaciones».
    assert.strictEqual(puedeRecibirSeccion('rh', 'empleado', 'reposiciones'), true);
    assert.strictEqual(puedeRecibirSeccion('rh', 'rh', 'reposiciones'), false);
    assert.strictEqual(quienesPuedenRecibir('rh', 'aprobaciones'), 'personal de Recursos Humanos');
    assert.strictEqual(nombreSeccionRestringida('aprobaciones'), 'Aprobaciones');
  });

  test('un rol desconocido, vacío o un módulo/sección inexistente da sin_acceso', () => {
    assert.strictEqual(nivelPorOmision('seguimiento', '', 'calendario'), 'sin_acceso');
    assert.strictEqual(nivelPorOmision('seguimiento', 'cliente', 'calendario'), 'sin_acceso');
    assert.strictEqual(nivelPorOmision('documentos', null, 'dashboard'), 'sin_acceso');
    assert.strictEqual(nivelPorOmision('nada', 'administrador', 'dashboard'), 'sin_acceso');
    assert.strictEqual(nivelPorOmision('documentos', 'administrador', 'nada'), 'sin_acceso');
  });
});

describe('secciones que solo admiten sin acceso o edición (119)', () => {
  test('solo «Honorarios» no admite lectura; el resto sí', () => {
    const { SOLO_EDICION, admiteLectura } = require('../src/config/permisos');
    assert.deepStrictEqual(SOLO_EDICION, { seguimiento: ['honorarios'], rh: ['reposiciones'] });
    assert.strictEqual(admiteLectura('seguimiento', 'honorarios'), false);
    for (const modulo of Object.keys(CATALOGO)) {
      for (const seccion of seccionesDe(modulo)) {
        if (SOLO_EDICION[modulo]?.includes(seccion)) continue;
        assert.strictEqual(admiteLectura(modulo, seccion), true, `${modulo}/${seccion}`);
      }
    }
  });
});
