const assert = require('node:assert');
const { describe, test } = require('node:test');
const { calcularFechaLimite } = require('../src/utils/fechaLimiteCumplimiento');

/**
 * Rebanada 120: fecha límite que se propone para una obligación del mes. Es el `dia_limite` del catálogo, del mes
 * siguiente al periodo, recorrido al lunes si cae en sábado o domingo. No necesita base de datos.
 */

describe('calcularFechaLimite', () => {
  test('es el día indicado del mes siguiente al periodo', () => {
    assert.strictEqual(calcularFechaLimite('2026-11', 17), '2026-12-17');
    assert.strictEqual(calcularFechaLimite('2026-05', 17), '2026-06-17');
  });

  test('de diciembre pasa al enero del año siguiente', () => {
    // 17 de enero de 2027 es domingo: se recorre al lunes 18.
    assert.strictEqual(calcularFechaLimite('2026-12', 17), '2027-01-18');
  });

  test('si cae en sábado se recorre al lunes', () => {
    // 17 de octubre de 2026 es sábado.
    assert.strictEqual(calcularFechaLimite('2026-09', 17), '2026-10-19');
  });

  test('si cae en domingo se recorre al lunes', () => {
    // 17 de enero de 2027 es domingo.
    assert.strictEqual(calcularFechaLimite('2026-12', 17), '2027-01-18');
  });

  test('un día entre semana no se mueve', () => {
    // 17 de diciembre de 2026 es jueves.
    assert.strictEqual(calcularFechaLimite('2026-11', 17), '2026-12-17');
  });

  test('un día que el mes siguiente no tiene se queda en su último día antes de recorrerlo', () => {
    // Febrero de 2026 termina el sábado 28: se recorre al lunes 2 de marzo.
    assert.strictEqual(calcularFechaLimite('2026-01', 31), '2026-03-02');
    // Febrero de 2028 (bisiesto) termina el martes 29.
    assert.strictEqual(calcularFechaLimite('2028-01', 31), '2028-02-29');
  });

  test('sin un día válido no hay fecha', () => {
    for (const malo of [null, undefined, 0, 32, -1, 1.5, '17', NaN]) {
      assert.strictEqual(calcularFechaLimite('2026-11', malo), null, String(malo));
    }
  });
});
