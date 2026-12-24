const assert = require('node:assert');
const { describe, test } = require('node:test');
const {
  TABLA_LFT,
  aniosCumplidos,
  diasDelAnio,
  periodosDeServicio,
  sumarMeses,
  repartirSolicitudes,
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

describe('periodos de servicio (rebanada 145)', () => {
  test('un periodo por año cumplido, con sus días, su aniversario y su caducidad a 18 meses', () => {
    const p = periodosDeServicio(f(2023, 1, 1), f(2028, 1, 1));
    assert.deepStrictEqual(
      p.map((x) => [x.numero, x.dias, x.desde, x.caduca]),
      [
        [1, 12, '2024-01-01', '2025-07-01'],
        [2, 14, '2025-01-01', '2026-07-01'],
        [3, 16, '2026-01-01', '2027-07-01'],
        [4, 18, '2027-01-01', '2028-07-01'],
        [5, 20, '2028-01-01', '2029-07-01'],
      ]
    );
    assert.deepStrictEqual(periodosDeServicio(f(2028, 1, 1), f(2028, 12, 31)), []);
  });
  test('cruza el tramo 5 → 6 y 10 → 11', () => {
    const dias = (ing, hoy) => periodosDeServicio(ing, hoy).map((x) => x.dias);
    assert.deepStrictEqual(dias(f(2022, 1, 1), f(2028, 1, 1)), [12, 14, 16, 18, 20, 22]);
    assert.strictEqual(dias(f(2016, 1, 1), f(2027, 1, 1)).at(-1), 24);
  });
  test('sumar meses: el día que no existe pasa al último del mes (31 ago + 18 meses)', () => {
    assert.strictEqual(sumarMeses(f(2025, 8, 31), 18).getTime(), f(2027, 2, 28).getTime());
    assert.strictEqual(sumarMeses(f(2026, 8, 31), 18).getTime(), f(2028, 2, 29).getTime());
    assert.strictEqual(sumarMeses(f(2025, 1, 31), 1).getTime(), f(2025, 2, 28).getTime());
    assert.strictEqual(sumarMeses(f(2025, 6, 15), 18).getTime(), f(2026, 12, 15).getTime());
  });
  test('la caducidad de un periodo con aniversario 31 de agosto cae a fin de mes', () => {
    const p = periodosDeServicio(f(2024, 8, 31), f(2025, 9, 1));
    assert.deepStrictEqual([p[0].desde, p[0].caduca], ['2025-08-31', '2027-02-28']);
  });
});

describe('reparto de solicitudes por periodo', () => {
  const periodos = () => periodosDeServicio(f(2023, 1, 1), f(2025, 1, 1)); // 1: 12 días (cad. 2025-07-01), 2: 14 (cad. 2026-07-01)
  const sol = (fecha_inicio, dias_habiles, estado = 'aprobada', id) => ({ id, fecha_inicio, dias_habiles, estado });

  test('descuenta del periodo más antiguo con saldo', () => {
    const r = repartirSolicitudes(periodos(), [sol('2025-02-01', 5)], f(2025, 2, 1));
    assert.deepStrictEqual(r.periodos.map((p) => p.tomados), [5, 0]);
    assert.strictEqual(r.sin_cubrir, 0);
  });
  test('una solicitud que cruza dos periodos usa el primero hasta agotarlo y sigue con el siguiente', () => {
    const r = repartirSolicitudes(periodos(), [sol('2025-02-01', 15, 'pendiente')], f(2025, 2, 1));
    assert.deepStrictEqual(r.periodos.map((p) => [p.pendientes, p.disponibles]), [[12, 0], [3, 11]]);
  });
  test('ordena por fecha de inicio y luego por id, sin importar el orden recibido', () => {
    const lista = [sol('2025-03-01', 10, 'aprobada', 2), sol('2025-02-01', 10, 'aprobada', 1)];
    const r = repartirSolicitudes(periodos(), lista, f(2025, 4, 1));
    assert.deepStrictEqual(r.periodos.map((p) => p.tomados), [12, 8]);
  });
  test('si el periodo viejo ya caducó el día de inicio, usa el siguiente', () => {
    const r = repartirSolicitudes(periodos(), [sol('2025-07-01', 3)], f(2025, 7, 1));
    assert.deepStrictEqual(r.periodos.map((p) => p.tomados), [0, 3]);
    const antes = repartirSolicitudes(periodos(), [sol('2025-06-30', 3)], f(2025, 7, 1));
    assert.deepStrictEqual(antes.periodos.map((p) => p.tomados), [3, 0]);
  });
  test('lo que no cabe en ningún periodo es sin_cubrir', () => {
    const r = repartirSolicitudes(periodos(), [sol('2025-02-01', 30)], f(2025, 2, 1));
    assert.strictEqual(r.sin_cubrir, 4);
    const tarde = repartirSolicitudes(periodos(), [sol('2026-07-01', 1)], f(2026, 7, 1));
    assert.strictEqual(tarde.sin_cubrir, 1);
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
  const sol = (fecha_inicio, dias_habiles, estado = 'aprobada') => ({ fecha_inicio, dias_habiles, estado });
  test('el saldo resta lo tomado y lo pendiente de los periodos vigentes', () => {
    const r = resumenDeSaldo({
      fechaIngreso: f(2023, 1, 1),
      hoy: f(2028, 1, 1),
      solicitudes: [sol('2027-03-04', 5), sol('2027-10-07', 3, 'pendiente')],
    });
    // hoy (2028-01-01) siguen vigentes los periodos 4 y 5; el 1, el 2 y el 3 ya caducaron
    assert.strictEqual(r.fecha_ingreso, '2023-01-01');
    assert.strictEqual(r.anios_cumplidos, 5);
    assert.strictEqual(r.ganados, 18 + 20);
    assert.strictEqual(r.tomados, 5);
    assert.strictEqual(r.pendientes, 3);
    // los 5 días de marzo salen del periodo 3 (aún vigente ese día) y los 3 de octubre del 4, porque el 3 ya caducó
    assert.strictEqual(r.caducados, 12 + 14 + (16 - 5));
    assert.strictEqual(r.disponibles, 18 - 3 + 20);
    assert.deepStrictEqual(r.proximo_aniversario, { fecha: '2029-01-01', dias: 22 });
    assert.strictEqual(r.periodos.length, 5);
    assert.deepStrictEqual(r.periodos[3], { numero: 4, desde: '2027-01-01', caduca: '2028-07-01', dias: 18, tomados: 0, pendientes: 3, disponibles: 15, vigente: true });
  });
  test('los días caducados no cuentan en disponibles y una aprobada en un periodo caducado no da saldo negativo', () => {
    // periodo 1 caduca el 2025-07-01; se tomaron 12 dentro del plazo y hoy ya caducó
    const r = resumenDeSaldo({
      fechaIngreso: f(2023, 1, 1),
      hoy: f(2026, 1, 1),
      solicitudes: [sol('2025-02-01', 12)],
    });
    assert.strictEqual(r.periodos[0].vigente, false);
    assert.strictEqual(r.periodos[0].disponibles, 0);
    assert.strictEqual(r.ganados, 14 + 16); // periodos 2 y 3 vigentes
    assert.strictEqual(r.caducados, 0);
    assert.strictEqual(r.disponibles, 30);
  });
  test('los días no tomados de un periodo caducado se cuentan como caducados', () => {
    const r = resumenDeSaldo({ fechaIngreso: f(2023, 1, 1), hoy: f(2025, 7, 1), solicitudes: [sol('2025-02-01', 2)] });
    assert.strictEqual(r.caducados, 10);
    assert.strictEqual(r.periodos[0].vigente, false);
    assert.strictEqual(r.disponibles, 14);
  });
  test('un periodo caduca justo a los 18 meses: el día anterior vale, el día de la fecha ya no', () => {
    const antes = resumenDeSaldo({ fechaIngreso: f(2023, 1, 1), hoy: f(2025, 6, 30), solicitudes: [] });
    assert.strictEqual(antes.periodos[0].vigente, true);
    const dia = resumenDeSaldo({ fechaIngreso: f(2023, 1, 1), hoy: f(2025, 7, 1), solicitudes: [] });
    assert.strictEqual(dia.periodos[0].vigente, false);
    assert.strictEqual(dia.caducados, 12);
  });
  test('una solicitud con inicio posterior a la caducidad del periodo viejo se descuenta del siguiente', () => {
    const r = resumenDeSaldo({ fechaIngreso: f(2023, 1, 1), hoy: f(2025, 7, 1), solicitudes: [sol('2025-07-04', 3, 'pendiente')] });
    assert.strictEqual(r.periodos[1].pendientes, 3);
    assert.strictEqual(r.disponibles, 11);
  });
  test('si no alcanza el saldo, disponibles queda negativo por lo que no cabe', () => {
    const r = resumenDeSaldo({ fechaIngreso: f(2023, 1, 1), hoy: f(2024, 1, 1), solicitudes: [sol('2024-01-04', 13, 'pendiente')] });
    assert.strictEqual(r.sin_cubrir, 1);
    assert.strictEqual(r.disponibles, -1);
  });
  test('sin fecha de ingreso todo es 0 y no hay aniversario', () => {
    const r = resumenDeSaldo({ fechaIngreso: null, hoy: f(2025, 1, 1), solicitudes: [] });
    assert.strictEqual(r.fecha_ingreso, null);
    assert.strictEqual(r.ganados, 0);
    assert.strictEqual(r.disponibles, 0);
    assert.strictEqual(r.proximo_aniversario, null);
    assert.deepStrictEqual(r.periodos, []);
  });
  test('sin fecha de ingreso lo tomado y lo pendiente dejan el saldo negativo, como antes', () => {
    const r = resumenDeSaldo({ fechaIngreso: null, hoy: f(2025, 1, 1), solicitudes: [sol('2025-01-04', 2), sol('2025-02-03', 1, 'pendiente')] });
    assert.strictEqual(r.tomados, 2);
    assert.strictEqual(r.pendientes, 1);
    assert.strictEqual(r.disponibles, -3);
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

describe('tabla anterior a 2023 (rebanada 165)', () => {
  const dias = (ing, hoy, politica) => periodosDeServicio(ing, hoy, politica).map((x) => x.dias);
  test('los aniversarios anteriores al 2023-01-01 traen los días de la ley de entonces', () => {
    // ingreso 2000-06-15: aniversarios 2001 a 2022 son años 1 a 22
    assert.deepStrictEqual(dias(f(2000, 6, 15), f(2022, 12, 31)), [6, 8, 10, 12, 14, 14, 14, 14, 14, 16, 16, 16, 16, 16, 18, 18, 18, 18, 18, 20, 20, 20]);
    assert.strictEqual(dias(f(1997, 6, 15), f(2022, 12, 31)).at(-1), 22); // año 25
  });
  test('el corte es el aniversario: el 2022-12-31 es de antes y el 2023-01-01 ya es la ley nueva', () => {
    assert.deepStrictEqual(dias(f(2021, 12, 31), f(2023, 1, 1)), [6]);
    assert.deepStrictEqual(dias(f(2022, 1, 1), f(2023, 1, 1)), [12]);
  });
  test('la política del despacho no cambia la tabla anterior', () => {
    const politica = TABLA_LFT.map((t) => ({ ...t, dias: 30 }));
    assert.deepStrictEqual(dias(f(2020, 1, 1), f(2023, 1, 1), politica), [6, 8, 30]);
  });
});

describe('kardex de vacaciones (rebanada 165)', () => {
  const { kardexDeVacaciones, antiguedad } = require('../src/utils/rhVacaciones');
  let id = 0;
  const tomo = (fecha_inicio, fecha_fin, dias_habiles, estado = 'aprobada', registro_anterior = 0) => ({
    id: (id += 1),
    fecha_inicio,
    fecha_fin,
    dias_habiles,
    estado,
    registro_anterior,
  });
  // Caso inventado de la rebanada.
  const HISTORIAL = [
    tomo('2021-12-20', '2021-12-22', 3, 'aprobada', 1),
    tomo('2022-03-07', '2022-03-09', 3, 'aprobada', 1),
    tomo('2022-12-26', '2022-12-30', 5, 'aprobada', 1),
    tomo('2023-04-03', '2023-04-05', 3, 'aprobada', 1),
    tomo('2024-01-02', '2024-01-05', 4, 'aprobada', 1),
    tomo('2024-08-05', '2024-08-16', 10, 'aprobada', 1),
    tomo('2024-12-30', '2024-12-31', 2, 'aprobada', 1),
    tomo('2025-04-14', '2025-04-16', 3, 'aprobada', 1),
    tomo('2025-08-04', '2025-08-15', 10, 'aprobada', 1),
    tomo('2026-08-10', '2026-08-12', 3),
  ];
  const INGRESO = f(2020, 11, 9);
  const HOY = f(2026, 11, 26);
  const kardex = (solicitudes, fechaIngreso = INGRESO, hoy = HOY) => kardexDeVacaciones({ fechaIngreso, hoy, solicitudes });

  test('el caso de la rebanada: totales, vencidos del año 4 e informativos', () => {
    const k = kardex(HISTORIAL);
    assert.deepStrictEqual(k.totales, { con_derecho: 90, tomadas: 46, vencidos: 5, saldo: 39, pendientes: 0, disponibles: 39 });
    assert.deepStrictEqual(k.informativos, { proporcion: 1.08, prima_estimada: 10.02 });
    assert.deepStrictEqual(
      k.renglones.filter((r) => r.tipo === 'aniversario').map((r) => [r.numero, r.con_derecho]),
      [[1, 6], [2, 8], [3, 16], [4, 18], [5, 20], [6, 22]],
    );
    assert.deepStrictEqual(
      k.renglones.filter((r) => r.tipo === 'vencidos').map((r) => [r.numero, r.dias, r.fecha]),
      [[4, 5, '2026-05-09']],
    );
    assert.strictEqual(k.renglones.length, 1 + 6 + 10 + 1);
  });

  test('los renglones van por fecha, con saldo acumulado y la forma de cada concepto', () => {
    const { renglones } = kardex(HISTORIAL);
    assert.deepStrictEqual(renglones[0], { tipo: 'ingreso', fecha: '2020-11-09', saldo: 0 });
    assert.deepStrictEqual(renglones[1], { tipo: 'aniversario', fecha: '2021-11-09', numero: 1, con_derecho: 6, vigencia: '2023-05-09', saldo: 6 });
    assert.deepStrictEqual(renglones[2], {
      tipo: 'vacaciones',
      fecha: '2021-12-20',
      id: HISTORIAL[0].id,
      fecha_inicio: '2021-12-20',
      fecha_fin: '2021-12-22',
      tomadas: 3,
      registro_anterior: true,
      saldo: 3,
    });
    assert.deepStrictEqual(renglones.map((r) => r.fecha), renglones.map((r) => r.fecha).sort());
    assert.strictEqual(renglones.at(-1).saldo, 39);
    assert.strictEqual(renglones.find((r) => r.fecha === '2026-08-10').registro_anterior, false);
  });

  test('el mismo día, el aniversario y los vencidos van antes que las vacaciones', () => {
    // el periodo 1 vence el 2025-01-09 y el aniversario 3 cae el 2025-07-09
    const solicitudes = [tomo('2025-07-09', '2025-07-09', 1), tomo('2025-01-09', '2025-01-09', 1)];
    const { renglones } = kardex(solicitudes, f(2022, 7, 9), f(2025, 7, 9));
    const delDia = (fecha) => renglones.filter((r) => r.fecha === fecha).map((r) => r.tipo);
    assert.deepStrictEqual(delDia('2025-01-09'), ['vencidos', 'vacaciones']);
    assert.deepStrictEqual(delDia('2025-07-09'), ['aniversario', 'vacaciones']);
  });

  test('saldo − pendientes = disponibles, con pendientes, una aprobada futura y días adelantados', () => {
    const casos = [
      [...HISTORIAL, tomo('2026-12-07', '2026-12-11', 5, 'pendiente'), tomo('2027-03-01', '2027-03-05', 5)],
      [tomo('2026-12-07', '2027-02-26', 60)],
      [tomo('2026-12-07', '2027-02-26', 100), tomo('2027-03-01', '2027-03-02', 2, 'pendiente')],
      [tomo('2022-01-03', '2022-01-07', 5, 'pendiente')],
    ];
    for (const solicitudes of casos) {
      const k = kardex(solicitudes);
      const resumen = resumenDeSaldo({ fechaIngreso: INGRESO, hoy: HOY, solicitudes });
      assert.strictEqual(k.totales.saldo - k.totales.pendientes, resumen.disponibles);
      assert.strictEqual(k.totales.disponibles, resumen.disponibles);
      assert.strictEqual(k.renglones.at(-1).saldo, k.totales.saldo);
      assert.ok(!k.renglones.some((r) => r.tipo === 'vacaciones' && solicitudes.find((s) => s.id === r.id).estado !== 'aprobada'));
    }
    const adelantados = kardex(casos[2]);
    assert.ok(adelantados.totales.saldo < 0);
    assert.strictEqual(adelantados.informativos.prima_estimada, 0, 'la prima nunca es negativa');
  });

  test('antes del primer aniversario la proporción corre desde el ingreso, contando hoy', () => {
    // 2026-01-01 a 2026-07-03 son 184 días de 365; el año 1 trae 12
    const k = kardex([], f(2026, 1, 1), f(2026, 7, 3));
    assert.deepStrictEqual(k.informativos, { proporcion: 6.05, prima_estimada: 1.51 });
  });

  test('sin fecha de ingreso no hay renglones ni informativos', () => {
    const k = kardex([], null);
    assert.deepStrictEqual(k, {
      renglones: [],
      totales: { con_derecho: 0, tomadas: 0, vencidos: 0, saldo: 0, pendientes: 0, disponibles: 0 },
      informativos: { proporcion: null, prima_estimada: null },
    });
  });

  test('antigüedad en años, meses y días', () => {
    assert.deepStrictEqual(antiguedad(INGRESO, HOY), { anios: 6, meses: 0, dias: 17 });
    assert.deepStrictEqual(antiguedad(f(2024, 3, 15), f(2026, 2, 14)), { anios: 1, meses: 10, dias: 30 });
    assert.deepStrictEqual(antiguedad(f(2026, 1, 31), f(2026, 2, 28)), { anios: 0, meses: 1, dias: 0 });
  });
});

describe('validar el registro del historial (rebanada 165)', () => {
  const { validarRegistroAnterior } = require('../src/utils/rhVacaciones');
  const hoy = f(2026, 12, 23);
  const base = { fecha_inicio: '2026-12-21', fecha_fin: '2026-12-23', dias: 3 };
  test('acepta un rango pasado (hasta hoy) y deja bajar los días por un festivo', () => {
    assert.deepStrictEqual(validarRegistroAnterior(base, hoy).datos, { fecha_inicio: '2026-12-21', fecha_fin: '2026-12-23', dias_habiles: 3 });
    assert.strictEqual(validarRegistroAnterior({ ...base, dias: 1 }, hoy).datos.dias_habiles, 1);
  });
  test('rechaza fechas inválidas o invertidas, fin futuro, sin días hábiles y días de más', () => {
    for (const cuerpo of [
      null,
      { ...base, fecha_inicio: '2026-02-31' },
      { ...base, fecha_fin: '2026-12-18' },
      { ...base, fecha_fin: '2026-12-24' },
      { fecha_inicio: '2026-12-19', fecha_fin: '2026-12-20', dias: 1 },
      { ...base, dias: 4 },
      { ...base, dias: 0 },
      { ...base, dias: 1.5 },
      { ...base, dias: '3' },
      { fecha_inicio: base.fecha_inicio, fecha_fin: base.fecha_fin },
    ]) {
      assert.ok(validarRegistroAnterior(cuerpo, hoy).error?.mensaje, JSON.stringify(cuerpo));
    }
  });
});
