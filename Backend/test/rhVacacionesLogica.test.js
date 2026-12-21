const assert = require('node:assert');
const { describe, test } = require('node:test');
const {
  TABLA_LFT,
  aniosCumplidos,
  diasDelAnio,
  diasGanados,
  contarDiasHabiles,
  proximoAniversario,
  resumenDeSaldo,
  minimoDeLey,
  validarSolicitudDeVacaciones,
} = require('../src/utils/rhVacaciones');

/** Rebanada 141: reglas puras de las vacaciones (LFT art. 76). Las fechas son locales; nunca `new Date('AAAA-MM-DD')`. */
const f = (a, m, d) => new Date(a, m - 1, d);

describe('años cumplidos', () => {
  test('el aniversario de hoy ya cuenta y el de mañana todavía no', () => {
    assert.strictEqual(aniosCumplidos(f(2020, 6, 15), f(2025, 6, 15)), 5);
    assert.strictEqual(aniosCumplidos(f(2020, 6, 16), f(2025, 6, 15)), 4);
  });
  test('menos de un año son 0 y una fecha futura también', () => {
    assert.strictEqual(aniosCumplidos(f(2025, 1, 10), f(2025, 12, 31)), 0);
    assert.strictEqual(aniosCumplidos(f(2030, 1, 10), f(2025, 12, 31)), 0);
  });
  test('quien ingresó un 29 de febrero cumple el 1 de marzo en años no bisiestos', () => {
    assert.strictEqual(aniosCumplidos(f(2020, 2, 29), f(2021, 2, 28)), 0);
    assert.strictEqual(aniosCumplidos(f(2020, 2, 29), f(2021, 3, 1)), 1);
    assert.strictEqual(aniosCumplidos(f(2020, 2, 29), f(2024, 2, 29)), 4);
  });
});

describe('días por año de servicio (tabla LFT)', () => {
  const esperado = { 0: 0, 1: 12, 2: 14, 3: 16, 4: 18, 5: 20, 6: 22, 10: 22, 11: 24, 15: 24, 16: 26, 20: 26, 21: 28, 25: 28, 26: 30, 30: 30, 31: 32, 35: 32, 50: 32 };
  for (const [anios, dias] of Object.entries(esperado)) {
    test(`año ${anios}: ${dias} días`, () => assert.strictEqual(diasDelAnio(Number(anios)), dias));
  }
  test('usa la política recibida cuando el despacho da más que la ley', () => {
    const politica = TABLA_LFT.map((t) => (t.anios_desde === 1 ? { ...t, dias: 15 } : t));
    assert.strictEqual(diasDelAnio(1, politica), 15);
    assert.strictEqual(diasDelAnio(2, politica), 14);
  });
  test('el mínimo de ley de un tramo', () => {
    assert.strictEqual(minimoDeLey(6), 22);
    assert.strictEqual(minimoDeLey(31), 32);
    assert.strictEqual(minimoDeLey(7), null);
  });
});

describe('días ganados', () => {
  test('suma los días de cada año cumplido', () => {
    assert.strictEqual(diasGanados(f(2025, 1, 1), f(2025, 12, 31)), 0);
    assert.strictEqual(diasGanados(f(2024, 1, 1), f(2025, 1, 1)), 12);
    assert.strictEqual(diasGanados(f(2020, 1, 1), f(2025, 1, 1)), 12 + 14 + 16 + 18 + 20);
  });
  test('cruza el tramo 5 → 6 y 10 → 11', () => {
    assert.strictEqual(diasGanados(f(2019, 1, 1), f(2025, 1, 1)), 12 + 14 + 16 + 18 + 20 + 22);
    assert.strictEqual(diasGanados(f(2014, 1, 1), f(2024, 1, 1)), 12 + 14 + 16 + 18 + 20 + 22 * 5);
    assert.strictEqual(diasGanados(f(2013, 1, 1), f(2024, 1, 1)), 12 + 14 + 16 + 18 + 20 + 22 * 5 + 24);
  });
});

describe('días hábiles', () => {
  test('un solo día hábil cuenta 1 y un sábado o domingo, 0', () => {
    assert.strictEqual(contarDiasHabiles(f(2026, 12, 21), f(2026, 12, 21)), 1);
    assert.strictEqual(contarDiasHabiles(f(2026, 12, 26), f(2026, 12, 27)), 0);
  });
  test('un rango que cruza fin de semana descuenta sábado y domingo', () => {
    // viernes 18 al martes 22 de diciembre de 2026: vie, lun y mar
    assert.strictEqual(contarDiasHabiles(f(2026, 12, 18), f(2026, 12, 22)), 3);
    assert.strictEqual(contarDiasHabiles(f(2026, 12, 21), f(2026, 12, 25)), 5);
    assert.strictEqual(contarDiasHabiles(f(2026, 12, 21), f(2027, 1, 1)), 10);
  });
  test('un rango al revés cuenta 0', () => {
    assert.strictEqual(contarDiasHabiles(f(2026, 12, 22), f(2026, 12, 21)), 0);
  });
});

describe('próximo aniversario y resumen de saldo', () => {
  test('da la fecha y los días que traerá', () => {
    const p = proximoAniversario(f(2020, 6, 15), f(2025, 6, 14));
    assert.deepStrictEqual(p, { fecha: '2025-06-15', dias: 20 });
    assert.deepStrictEqual(proximoAniversario(f(2020, 6, 15), f(2025, 6, 15)), { fecha: '2026-06-15', dias: 22 });
  });
  test('el saldo resta lo tomado y lo pendiente', () => {
    const r = resumenDeSaldo({ fechaIngreso: f(2020, 1, 1), hoy: f(2025, 1, 1), tomados: 5, pendientes: 3 });
    assert.deepStrictEqual(r, {
      fecha_ingreso: '2020-01-01',
      anios_cumplidos: 5,
      ganados: 80,
      tomados: 5,
      pendientes: 3,
      disponibles: 72,
      proximo_aniversario: { fecha: '2026-01-01', dias: 22 },
    });
  });
  test('sin fecha de ingreso todo es 0 y no hay aniversario', () => {
    const r = resumenDeSaldo({ fechaIngreso: null, hoy: f(2025, 1, 1), tomados: 0, pendientes: 0 });
    assert.strictEqual(r.fecha_ingreso, null);
    assert.strictEqual(r.ganados, 0);
    assert.strictEqual(r.disponibles, 0);
    assert.strictEqual(r.proximo_aniversario, null);
  });
});

describe('validar la solicitud de vacaciones', () => {
  const hoy = f(2026, 12, 21);
  test('acepta un rango con días hábiles y calcula cuántos son', () => {
    const r = validarSolicitudDeVacaciones({ fecha_inicio: '2026-12-28', fecha_fin: '2027-01-01' }, hoy);
    assert.strictEqual(r.error, undefined);
    assert.deepStrictEqual(r.datos, { fecha_inicio: '2026-12-28', fecha_fin: '2027-01-01', motivo: '', dias_habiles: 5 });
  });
  test('el motivo es opcional y se recorta', () => {
    const r = validarSolicitudDeVacaciones({ fecha_inicio: '2026-12-28', fecha_fin: '2026-12-28', motivo: '  Viaje ' }, hoy);
    assert.strictEqual(r.datos.motivo, 'Viaje');
  });
  test('rechaza un rango solo de fin de semana', () => {
    const r = validarSolicitudDeVacaciones({ fecha_inicio: '2026-12-26', fecha_fin: '2026-12-27' }, hoy);
    assert.match(r.error.mensaje, /día hábil/);
  });
  test('rechaza horas, fechas inválidas, fin anterior, inicio muy atrás y motivo largo', () => {
    const base = { fecha_inicio: '2026-12-28', fecha_fin: '2026-12-28' };
    assert.ok(validarSolicitudDeVacaciones({ ...base, hora_inicio: '09:00', hora_fin: '10:00' }, hoy).error);
    assert.ok(validarSolicitudDeVacaciones({ ...base, fecha_fin: '2026-02-31' }, hoy).error);
    assert.ok(validarSolicitudDeVacaciones({ ...base, fecha_fin: '2026-12-27' }, hoy).error);
    assert.ok(validarSolicitudDeVacaciones({ fecha_inicio: '2026-10-01', fecha_fin: '2026-10-02' }, hoy).error);
    assert.ok(validarSolicitudDeVacaciones({ ...base, motivo: 'x'.repeat(501) }, hoy).error);
    assert.ok(validarSolicitudDeVacaciones(null, hoy).error);
  });
});
