import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buscarPdf,
  completarConEstado,
  parsearCsv,
  revisionesDelHistorial,
  ubicarArchivos,
} from '../src/modulos/sat/logica/leerCarpeta.js'

// Rebanada 105d: lectura en el navegador de la carpeta del programa de descarga del SAT.

const AHORA = new Date(2026, 11, 11, 12, 0)
const CABECERA =
  'fecha,rfc,nombre,opinion,folio_32d,estatus,regimenes,codigo_postal,csf_ok,opinion_ok,alertas'

test('parsearCsv entiende BOM, comillas, comas dentro del texto y CRLF', () => {
  const filas = parsearCsv('﻿a,b\r\n"x, y","di ""hola"""\r\n')
  assert.deepEqual(filas, [
    ['a', 'b'],
    ['x, y', 'di "hola"'],
  ])
})

test('revisionesDelHistorial convierte la fila al contrato de la API', () => {
  const texto = `${CABECERA}\n11/12/2026 09:05,aaa010101aaa,"Prueba, SA",Positivo,25NA1,ACTIVO,Reg A; Reg B,88000,Sí,No,Alerta 1 | Alerta 2\n`
  const [r] = revisionesDelHistorial(texto, 7, AHORA)
  assert.equal(r.revision.rfc, 'AAA010101AAA')
  assert.equal(r.revision.fecha_revision, '2026-12-11 09:05:00')
  assert.equal(r.revision.nombre, 'Prueba, SA')
  assert.equal(r.revision.opinion, 'positivo')
  assert.deepEqual([r.revision.csf_ok, r.revision.opinion_ok], [true, false])
  assert.deepEqual(r.revision.regimenes, ['Reg A', 'Reg B'])
  assert.deepEqual(r.revision.alertas, ['Alerta 1', 'Alerta 2'])
  assert.equal(r.revision.codigo_postal, '88000')
})

// Rebanada 195: el historial no trae el vencimiento de la e.firma ni los errores; están en el estado del motor.
test('completarConEstado agrega vencimiento y errores solo a la revisión que les corresponde', () => {
  const texto = [
    CABECERA,
    '10/12/2026 09:05,AAA010101AAA,A,POSITIVO,,,,,Sí,Sí,',
    '11/12/2026 09:05,AAA010101AAA,A,INSCRITO SIN OBLIGACIONES,,,,,No,Sí,',
    '11/12/2026 09:05,BBB020202BBB,B,POSITIVO,,,,,Sí,Sí,',
  ].join('\n')
  const estado = JSON.stringify({
    AAA010101AAA: {
      ultima_revision: '11/12/2026 09:05',
      efirma_vence: '20/01/2027',
      errores: ['Constancia: falló'],
    },
    BBB020202BBB: { ultima_revision: '09/12/2026 09:05', efirma_vence: 'xx', errores: ['viejo'] },
  })
  const filas = completarConEstado(revisionesDelHistorial(texto, 7, AHORA), estado)
  assert.deepEqual(
    filas.map(({ revision: r }) => [r.efirma_vence, r.errores, r.sentido_32d]),
    [
      [null, [], 'POSITIVO'],
      ['2027-01-20', ['Constancia: falló'], 'INSCRITO SIN OBLIGACIONES'],
      [null, [], 'POSITIVO'],
    ],
  )
})

test('sin estado o con un estado dañado, las revisiones se cargan igual', () => {
  const texto = `${CABECERA}\n11/12/2026 09:05,AAA010101AAA,A,,,,,,No,No,\n`
  for (const estado of ['', '{roto', 'null', '[]']) {
    const [f] = completarConEstado(revisionesDelHistorial(texto, 7, AHORA), estado)
    assert.equal(f.revision.efirma_vence, null)
    assert.deepEqual(f.revision.errores, [])
  }
})

test('descarta RFC inválidos, fechas raras y lo anterior a la ventana de días', () => {
  const texto = [
    CABECERA,
    '11/12/2026 09:05,XX,malo,,,,,,No,No,',
    '31/02/2026 09:05,AAA010101AAA,fecha imposible,,,,,,No,No,',
    '01/12/2026 09:05,AAA010101AAA,fuera de 7 días,,,,,,No,No,',
    '05/12/2026 09:05,AAA010101AAA,dentro,,,,,,No,No,',
  ].join('\n')
  const r = revisionesDelHistorial(texto, 7, AHORA)
  assert.deepEqual(
    r.map((x) => x.revision.nombre),
    ['dentro'],
  )
})

test('una misma revisión repetida queda una sola vez, con la última fila', () => {
  const texto = `${CABECERA}\n11/12/2026 09:05,AAA010101AAA,primera,,,,,,No,No,\n11/12/2026 09:05,AAA010101AAA,segunda,,,,,,No,No,\n`
  const r = revisionesDelHistorial(texto, 7, AHORA)
  assert.deepEqual(
    r.map((x) => x.revision.nombre),
    ['segunda'],
  )
})

const archivo = (ruta, size = 10) => ({
  webkitRelativePath: ruta,
  name: ruta.split('/').pop(),
  size,
})

test('ubicarArchivos encuentra el historial y los PDFs aunque se elija la carpeta padre', () => {
  const archivos = [
    archivo('Documents/SAT Diario/_Resumen/historial.csv'),
    archivo('Documents/SAT Diario/AAA010101AAA - Prueba/2026/12/AAA010101AAA_CSF_20261211.pdf'),
    archivo('Documents/SAT Diario/AAA010101AAA - Prueba/2026/12/AAA010101AAA_32D_20261211.pdf'),
    archivo('Documents/SAT Diario/AAA010101AAA - Prueba/AAA010101AAA_CSF_VIGENTE.pdf'),
    archivo('Documents/SAT Diario/BBB020202BBB - Otra/2026/12/AAA010101AAA_CSF_20261211.pdf'),
    archivo('Documents/Otros/AAA010101AAA - Prueba/2026/12/AAA010101AAA_CSF_20261212.pdf'),
  ]
  const { historial, pdfs } = ubicarArchivos(archivos)
  assert.equal(historial.name, 'historial.csv')
  assert.deepEqual([...pdfs.keys()].sort(), [
    'AAA010101AAA|32D|20261211',
    'AAA010101AAA|CSF|20261211',
  ])
  assert.ok(buscarPdf(pdfs, 'AAA010101AAA', 'CSF', new Date(2026, 11, 11, 9, 5)))
  assert.equal(buscarPdf(pdfs, 'AAA010101AAA', 'CSF', new Date(2026, 11, 12)), undefined)
})

test('sin historial no hay nada que importar y los PDFs enormes se ignoran', () => {
  assert.equal(ubicarArchivos([archivo('X/otra.txt')]).historial, null)
  const { pdfs } = ubicarArchivos([
    archivo('S/_Resumen/historial.csv'),
    archivo('S/AAA010101AAA/2026/12/AAA010101AAA_CSF_20261211.pdf', 11 * 1024 * 1024),
  ])
  assert.equal(pdfs.size, 0)
})

// Motor v2.0.1: «Resúmenes/Historial de revisiones.csv» y PDFs en «Clientes/<RFC> - <Nombre>/…».
const RAIZ_V2 = 'sat_diario/'
const CLIENTE_V2 = `${RAIZ_V2}Clientes/AAA010101AAA - Prueba, S.A. de C.V`

test('ubicarArchivos entiende la estructura del motor v2.0.1', () => {
  const archivos = [
    archivo(`${RAIZ_V2}Resúmenes/Historial de revisiones.csv`),
    archivo(`otra/_Sistema/Estado/ultimo_estado.json`),
    archivo(`${RAIZ_V2}_Sistema/Estado/ultimo_estado.json`),
    archivo(
      `${CLIENTE_V2}/Constancia de Situación Fiscal/2026/12 Diciembre/CSF AAA010101AAA 18-12-2026.pdf`,
    ),
    archivo(`${CLIENTE_V2}/Opinión 32-D/2026/12 Diciembre/32D AAA010101AAA 17-12-2026.pdf`),
    archivo(`${CLIENTE_V2}/CSF VIGENTE - AAA010101AAA.pdf`),
    archivo(`${CLIENTE_V2}/32D VIGENTE - AAA010101AAA.pdf`),
    // Un PDF de otro RFC dentro de la carpeta de este cliente no cuenta
    archivo(`${CLIENTE_V2}/Opinión 32-D/2026/12 Diciembre/32D BBB020202BBB 17-12-2026.pdf`),
    archivo(`otra/Clientes/AAA010101AAA - Prueba/CSF VIGENTE - AAA010101AAA.pdf`),
  ]
  const { historial, estado, pdfs } = ubicarArchivos(archivos)
  assert.equal(historial.name, 'Historial de revisiones.csv')
  assert.equal(estado, archivos[2])
  assert.deepEqual([...pdfs.keys()].sort(), [
    'AAA010101AAA|32D|20261217',
    'AAA010101AAA|32D|VIGENTE',
    'AAA010101AAA|CSF|20261218',
    'AAA010101AAA|CSF|VIGENTE',
  ])
})

test('el nombre «Resúmenes» se reconoce aunque el sistema lo entregue descompuesto (NFD)', () => {
  const { historial } = ubicarArchivos([
    archivo(`${RAIZ_V2}${'Resúmenes'.normalize('NFD')}/Historial de revisiones.csv`),
  ])
  assert.ok(historial)
})

test('buscarPdf usa la copia VIGENTE solo para la revisión más reciente cuando no hay PDF fechado', () => {
  const vigente = archivo(`${CLIENTE_V2}/32D VIGENTE - AAA010101AAA.pdf`)
  const pdfs = new Map([['AAA010101AAA|32D|VIGENTE', vigente]])
  const hoy = new Date(2026, 11, 18, 9, 38)
  assert.equal(buscarPdf(pdfs, 'AAA010101AAA', '32D', hoy, { esLaMasReciente: true }), vigente)
  assert.equal(buscarPdf(pdfs, 'AAA010101AAA', '32D', hoy), undefined)
})
