const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { describe, test } = require('node:test');
const { semaforoDeCumplimiento, fechasDeCorte } = require('../src/utils/semaforoCumplimiento');

/**
 * Rebanada 104c: la regla del semáforo vive dos veces (frontend para pintar cada celda y backend para los totales
 * del administrador). Esta prueba las mantiene iguales; no usa la base de datos.
 */

const ESTADOS = ['pendiente', 'en_proceso', 'presentado', 'pagado', 'no_aplica'];
// Cerca de la medianoche, fin de mes y fin de año, que es donde fallan las fechas en UTC.
const HOYS = [new Date(2026, 11, 10, 12, 0), new Date(2026, 11, 10, 23, 59), new Date(2026, 0, 1, 0, 5), new Date(2026, 11, 30, 23, 30), new Date(2028, 1, 27, 0, 1)];

const sumarDias = (hoy, dias) => {
  const fecha = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias);
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
};

describe('semáforo de cumplimientos: backend igual al frontend', () => {
  test('da la misma clave para cada estado, fecha límite y día de hoy', async () => {
    const ruta = path.join(__dirname, '../../Seguimiento-proyectos/src/utils/semaforoCumplimiento.js');
    const frontend = await import(pathToFileURL(ruta).href);
    let comparadas = 0;
    for (const hoy of HOYS) {
      for (const estado of ESTADOS) {
        for (let dias = -40; dias <= 40; dias += 1) {
          const celda = { estado, fecha_limite: sumarDias(hoy, dias) };
          assert.strictEqual(semaforoDeCumplimiento(celda, hoy).clave, frontend.semaforoDeCumplimiento(celda, hoy).clave, JSON.stringify([celda, hoy]));
          comparadas += 1;
        }
        const sinFecha = { estado, fecha_limite: null };
        assert.strictEqual(semaforoDeCumplimiento(sinFecha, hoy).clave, frontend.semaforoDeCumplimiento(sinFecha, hoy).clave);
      }
    }
    assert.ok(comparadas > 1000);
  });

  test('«vence pronto» es de 0 a 3 días y vencido es un día pasado', () => {
    const hoy = new Date(2026, 11, 10, 23, 59);
    const clave = (dias) => semaforoDeCumplimiento({ estado: 'pendiente', fecha_limite: sumarDias(hoy, dias) }, hoy).clave;
    assert.deepStrictEqual([-1, 0, 3, 4].map(clave), ['vencido', 'vence-pronto', 'vence-pronto', 'en-tiempo']);
  });
});

describe('fechasDeCorte', () => {
  test('da hoy y el último día de «vence pronto» con la fecha local, cruzando mes y año', () => {
    assert.deepStrictEqual(fechasDeCorte(new Date(2026, 11, 30, 23, 59)), { hoy: '2026-12-30', limitePronto: '2027-01-02' });
    assert.deepStrictEqual(fechasDeCorte(new Date(2028, 1, 27, 0, 1)), { hoy: '2028-02-27', limitePronto: '2028-03-01' });
  });
});
