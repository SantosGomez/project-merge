const assert = require('node:assert');
const { describe, test } = require('node:test');
const {
  validarIncapacidad,
  contarDiasNaturales,
  TIPOS_INCAPACIDAD,
  DIAS_MAXIMOS,
} = require('../src/utils/rhIncapacidades');

/** Rebanada 142: reglas puras de las incapacidades de Recursos Humanos. */

const HOY = new Date(2026, 11, 21);
const base = { tipo: 'enfermedad_general', fecha_inicio: '2026-12-10', fecha_fin: '2026-12-14' };
const validar = (cambio) => validarIncapacidad({ ...base, ...cambio }, HOY);

describe('días naturales', () => {
  test('cuentan inicio y fin, fines de semana incluidos', () => {
    assert.strictEqual(contarDiasNaturales('2026-12-10', '2026-12-10'), 1);
    assert.strictEqual(contarDiasNaturales('2026-12-10', '2026-12-14'), 5);
    assert.strictEqual(contarDiasNaturales('2026-12-30', '2027-01-02'), 4);
    assert.strictEqual(contarDiasNaturales('2028-02-28', '2028-03-01'), 3);
  });
});

describe('validarIncapacidad', () => {
  test('acepta un cuerpo completo y normaliza folio y observaciones', () => {
    const r = validar({ folio: '  AB-123  ', observaciones: '  reposo  ' });
    assert.deepStrictEqual(r.datos, {
      tipo: 'enfermedad_general',
      fecha_inicio: '2026-12-10',
      fecha_fin: '2026-12-14',
      folio: 'AB-123',
      observaciones: 'reposo',
      dias: 5,
    });
  });

  test('folio y observaciones son opcionales y quedan en null', () => {
    const r = validar({ folio: '  ', observaciones: undefined });
    assert.strictEqual(r.datos.folio, null);
    assert.strictEqual(r.datos.observaciones, null);
  });

  test('los tres tipos son válidos y cualquier otro no', () => {
    assert.deepStrictEqual(TIPOS_INCAPACIDAD, ['enfermedad_general', 'riesgo_trabajo', 'maternidad']);
    for (const tipo of TIPOS_INCAPACIDAD) assert.ok(validar({ tipo }).datos);
    for (const tipo of ['otro', '', undefined, 5, null]) assert.ok(validar({ tipo }).error, String(tipo));
  });

  test('rechaza fechas que no son reales o van al revés', () => {
    for (const cambio of [
      { fecha_inicio: '2026-02-30' },
      { fecha_inicio: '10-12-2026' },
      { fecha_fin: undefined },
      { fecha_fin: 20261214 },
      { fecha_fin: '2026-12-09' },
    ]) {
      assert.ok(validar(cambio).error, JSON.stringify(cambio));
    }
  });

  test('el rango máximo es de 365 días y el límite exacto pasa', () => {
    assert.strictEqual(DIAS_MAXIMOS, 365);
    assert.ok(validar({ fecha_inicio: '2026-06-01', fecha_fin: '2027-05-31' }).datos);
    assert.ok(validar({ fecha_inicio: '2026-06-01', fecha_fin: '2027-06-01' }).error);
  });

  test('no más de un año atrás ni un año adelante de hoy', () => {
    assert.ok(validar({ fecha_inicio: '2025-12-21', fecha_fin: '2025-12-22' }).datos);
    assert.ok(validar({ fecha_inicio: '2025-12-20', fecha_fin: '2025-12-22' }).error);
    assert.ok(validar({ fecha_inicio: '2027-12-20', fecha_fin: '2027-12-21' }).datos);
    assert.ok(validar({ fecha_inicio: '2027-12-21', fecha_fin: '2027-12-22' }).error);
  });

  test('folio solo con letras, números y guiones, hasta 30', () => {
    assert.ok(validar({ folio: 'A'.repeat(30) }).datos);
    assert.ok(validar({ folio: 'A'.repeat(31) }).error);
    for (const folio of ['AB 12', 'AB/12', 'AB_12', "A'B", 123]) assert.ok(validar({ folio }).error, String(folio));
  });

  test('observaciones hasta 500 letras', () => {
    assert.ok(validar({ observaciones: 'a'.repeat(500) }).datos);
    assert.ok(validar({ observaciones: 'a'.repeat(501) }).error);
    assert.ok(validar({ observaciones: 7 }).error);
  });

  test('un cuerpo que no es objeto da error en lugar de fallar', () => {
    for (const c of [null, undefined, 'x', 3]) assert.ok(validarIncapacidad(c, HOY).error);
  });

  test('los mensajes no repiten el tipo ni las observaciones (datos de salud)', () => {
    const r = validar({ observaciones: 'x'.repeat(501), tipo: 'maternidad' });
    assert.doesNotMatch(r.error.mensaje, /xxx|maternidad/);
  });
});
