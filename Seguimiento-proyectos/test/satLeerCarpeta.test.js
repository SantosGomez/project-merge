import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buscarPdf,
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
