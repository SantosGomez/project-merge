const assert = require('node:assert');
const { describe, test } = require('node:test');
const { calcularFechaLimite, fechaLimiteDeCliente, mesDeTrabajo } = require('../src/utils/fechaLimiteCumplimiento');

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

describe('fechaLimiteDeCliente (rebanada 146)', () => {
  const isr = { nombre: 'Pagos Provisionales de ISR', dia_limite: 17 };
  const rfcCon = (digito) => `ZZT01010${digito}AA1`;
  const de = (obligacion, rfc, dictaminada = false) => fechaLimiteDeCliente('2026-11', obligacion, { rfc, dictaminada });

  test('noviembre vence en diciembre, con 1 a 5 días hábiles más según el sexto dígito del RFC', () => {
    const esperadas = { 1: '18', 2: '18', 3: '21', 4: '21', 5: '22', 6: '22', 7: '23', 8: '23', 9: '24', 0: '24' };
    for (const [digito, dia] of Object.entries(esperadas)) assert.strictEqual(de(isr, rfcCon(digito)), `2026-12-${dia}`, digito);
    // Persona física (13 caracteres): también cuenta el último número de la fecha, no la homoclave.
    assert.strictEqual(de(isr, 'ZZTT010103AA9'), '2026-12-21');
  });

  test('una empresa dictaminada o sin RFC válido se queda en el día 17', () => {
    assert.strictEqual(de(isr, rfcCon(9), true), '2026-12-17');
    for (const rfc of [null, '', 'NO-ES-RFC']) assert.strictEqual(de(isr, rfc), '2026-12-17', String(rfc));
  });

  test('solo ISR, IVA, retenciones y DIOT suman días', () => {
    const conDias = ['Pagos Provisionales de ISR', 'Pagos Definitivos de IVA', 'Retenciones de ISR/IVA enteradas', 'DIOT', 'Pagos Definitivos de IVA Retenciones', 'Pagos Definitivos de ISR Retenciones por Arrendamientos'];
    const sinDias = ['Cuotas IMSS (SUA)', 'ISN (impuesto sobre nómina)', 'Balanza de comprobación (contabilidad electrónica)', 'Otra'];
    for (const nombre of conDias) assert.strictEqual(de({ nombre, dia_limite: 17 }, rfcCon(1)), '2026-12-18', nombre);
    for (const nombre of sinDias) assert.strictEqual(de({ nombre, dia_limite: 17 }, rfcCon(1)), '2026-12-17', nombre);
    assert.strictEqual(de({ nombre: 'DIOT', dia_limite: null }, rfcCon(1)), null);
  });
});

describe('mesDeTrabajo (rebanada 146)', () => {
  test('es el mes anterior al de hoy, también el día 31 y en enero', () => {
    assert.strictEqual(mesDeTrabajo(new Date(2026, 11, 22)), '2026-11');
    assert.strictEqual(mesDeTrabajo(new Date(2026, 11, 31)), '2026-11');
    assert.strictEqual(mesDeTrabajo(new Date(2027, 0, 1)), '2026-12');
  });
});
