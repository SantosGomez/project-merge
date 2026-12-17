import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { ROLES_QUE_PUEDEN_RECIBIR, puedeRecibirSeccion } from '../src/utils/permisosCatalogo.js'
import { OPCIONES_NIVEL, notaDeSeccion, opcionesDeNivel } from '../src/utils/permisosUsuario.js'

/*
 * Rebanada 65e: «Resumen del equipo» por equipo, filtro «Mis documentos» por rol Contador, textos en solo
 * lectura y «Acceso denegado» con el nombre de la sección.
 */

const requerir = createRequire(import.meta.url)
const leer = (ruta) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8')
const normalizar = (texto) => texto.replace(/\r\n/g, '\n')
const plantillaDe = (fuente) => normalizar(fuente.split('<script')[0])

describe('65e: la sección «Resumen del equipo» no se le puede dar a recepcionista ni a sistemas', () => {
  it('la copia del frontend coincide con la del backend', () => {
    const backend = requerir('../../Backend/src/config/permisos.js')
    assert.deepEqual(ROLES_QUE_PUEDEN_RECIBIR, backend.ROLES_QUE_PUEDEN_RECIBIR)
    for (const rol of [
      'administrador',
      'contador',
      'auxiliar',
      'recepcionista',
      'usuarios_de_sistema',
      null,
    ]) {
      assert.equal(
        puedeRecibirSeccion('seguimiento', rol, 'resumen_equipo'),
        backend.puedeRecibirSeccion('seguimiento', rol, 'resumen_equipo'),
        String(rol),
      )
    }
  })

  it('el diálogo deshabilita lectura y edición y lo explica', () => {
    const opciones = opcionesDeNivel('seguimiento', 'recepcionista', 'resumen_equipo')
    assert.deepEqual(
      opciones.map((o) => [o.value, Boolean(o.disable)]),
      [
        ['sin_acceso', false],
        ['lectura', true],
        ['edicion', true],
      ],
    )
    assert.match(
      notaDeSeccion('seguimiento', 'recepcionista', 'resumen_equipo'),
      /solo.*administradores, contadores y auxiliares/,
    )
    // Quien sí puede recibirla ve las tres opciones activas.
    assert.deepEqual(opcionesDeNivel('seguimiento', 'contador', 'resumen_equipo'), OPCIONES_NIVEL)
    assert.equal(notaDeSeccion('seguimiento', 'contador', 'resumen_equipo'), '')
  })

  it('«Auditorías» solo la pueden tener administradores y contadores (decisión 2026-12-02)', () => {
    for (const rol of ['auxiliar', 'recepcionista', 'usuarios_de_sistema']) {
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'auditorias'), false, rol)
      assert.deepEqual(
        opcionesDeNivel('seguimiento', rol, 'auditorias').map((o) => Boolean(o.disable)),
        [false, true, true],
        rol,
      )
      assert.match(
        notaDeSeccion('seguimiento', rol, 'auditorias'),
        /solo.*administradores y contadores\./,
      )
    }
    for (const rol of ['administrador', 'contador']) {
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'auditorias'), true, rol)
      assert.equal(notaDeSeccion('seguimiento', rol, 'auditorias'), '')
    }
  })

  it('«Puede editar» en el Dashboard de Documentos aclara que no cambia estados a Recepcionista ni Practicante', () => {
    for (const rol of ['recepcionista', 'practicante']) {
      assert.match(notaDeSeccion('documentos', rol, 'dashboard'), /no permite cambiar el estado/)
    }
    assert.equal(notaDeSeccion('documentos', 'contador', 'dashboard'), '')
    assert.equal(notaDeSeccion('documentos', 'recepcionista', 'recepcion'), '')
  })

  it('el diálogo usa las opciones y la nota de cada sección', () => {
    const dialogo = leer('../src/components/PermisosUsuarioDialog.vue')
    assert.match(
      dialogo,
      /:options="\s*opcionesDeNivel\(modulo\.modulo, modulo\.rol, seccion\.seccion, seccion\.nivel\)\s*"/,
    )
    assert.match(dialogo, /notaDeSeccion\(modulo\.modulo, modulo\.rol, seccion\.seccion\)/)
  })
})

describe('65e: «Resumen del equipo» en pantalla', () => {
  const pagina = leer('../src/pages/AdminDashboardPage.vue')

  it('el auxiliar nunca asigna ni cambia prioridades ni ve auditorías aunque tenga edición', () => {
    assert.match(
      pagina,
      /const puedeEditar = computed\(\s*\(\) =>\s*\(nivelEn\(session, 'seguimiento', 'resumen_equipo'\) === 'edicion' && !session\.esAuxiliar\) \|\|\s*editaDespacho\.value,?\s*\)/,
    )
    assert.match(
      pagina,
      /const veAuditorias = computed\(\s*\(\) =>\s*nivelEn\(session, 'seguimiento', 'auditorias'\) !== 'sin_acceso' && !session\.esAuxiliar,?\s*\)/,
    )
  })

  it('un auxiliar con edición no ve el aviso de solo lectura engañoso: se explica su caso', () => {
    assert.match(plantillaDe(pagina), /session\.esAuxiliar/)
  })

  it('para quien no es administrador, el texto habla de su equipo y no de todo el despacho', () => {
    const plantilla = plantillaDe(pagina)
    assert.ok(plantilla.includes('Revisa el avance de todas las auditorías: sus indicadores'))
    assert.match(plantilla, /Revisa el avance de tus auditorías/)
    assert.match(
      plantilla,
      /Revisa cuántos \{\{ textoCasos \}\} tiene\s+<template v-if="veDespacho">todo el despacho<\/template>\s+<template v-else-if="session\.esContador">tu equipo \(tú y tus auxiliares\)<\/template>\s+<template v-else>tu equipo \(tu contador y los demás auxiliares\)<\/template>/,
    )
  })
})

describe('65e: filtro «Mis documentos» del Dashboard de Documentos', () => {
  const dashboard = leer('../src/modulos/documentos/pages/DashboardPage.vue')

  it('lo ve quien tiene rol Contador en Documentos, sin depender de Recepción', () => {
    assert.match(
      dashboard,
      /const esContador = computed\(\(\) => sesionApp\.rolDocumentos === 'Contador'\)/,
    )
    assert.doesNotMatch(dashboard, /puedeCambiarEstado\.value && !puedeRecepcionar\.value/)
  })
})

describe('65e: textos de solo lectura', () => {
  it('«Mis casos» dice que solo puedes consultar; con edición conserva el texto de siempre', () => {
    const plantilla = plantillaDe(leer('../src/pages/MyCasesPage.vue'))
    // El texto largo se parte en varias líneas en la plantilla: se compara con los espacios unificados.
    const plantillaUnida = plantilla.replace(/\s+/g, ' ')
    assert.ok(
      plantillaUnida.includes(
        'Aquí están los casos que registraste, los que te asignó el administrador, los de tus auxiliares y los de los contadores a los que apoyas. Cambia el estado desde la lista; usa «Ver» para consultar la ficha completa sin cambiarla y «Editar» para modificarla.',
      ),
    )
    assert.match(plantilla, /<p v-if="soloConsulta" class="my-cases-page__lead">/)
    assert.match(plantilla, /Solo puedes consultarlos: usa «Ver»\s+para abrir la ficha completa/)
  })

  it('Auditorías dice que solo puedes consultar; con edición conserva el texto de siempre', () => {
    const plantilla = plantillaDe(leer('../src/pages/AuditoriasPage.vue'))
    assert.ok(
      plantilla.includes(
        'Registra y da seguimiento a las auditorías asignadas. Cambia el estado y el resto de los\n        datos con «Editar».',
      ),
    )
    assert.match(plantilla, /<p v-if="!puedeEditar" class="auditorias-page__lead">/)
    assert.match(plantilla, /Consulta las auditorías asignadas y su avance\. Solo puedes consultar/)
  })
})

describe('65e: «Acceso denegado» por sección', () => {
  const aviso = leer('../src/components/AccessDenied.vue')

  it('nombra la sección cuando el motivo es su permiso, en tres partes', () => {
    assert.match(aviso, /nombreDeSeccion\(modulo, seccion\)/)
    assert.match(aviso, /No tienes acceso a \{\{ seccionSinPermiso \}\}\./)
    assert.match(
      aviso,
      /Tu cuenta no tiene permiso para esta sección:\s+pide\s+a un administrador que te lo dé\./,
    )
  })

  it('sin el módulo o por otro motivo conserva su texto', () => {
    assert.match(aviso, /Esta dirección pertenece a una pantalla de otro perfil/)
    assert.match(aviso, /modulo === MODULOS\.documentos && !sesion\.rolDocumentos\) return null/)
  })
})

describe('65e: detalle del contador, tarjeta de entregas y auxiliar', () => {
  const detalle = normalizar(leer('../src/components/DetalleContador.vue'))
  const atencion = normalizar(leer('../src/components/ResumenAtencion.vue'))
  const pagina = normalizar(leer('../src/pages/AdminDashboardPage.vue'))

  it('el texto de prioridad solo sale si se puede cambiar y no avisa a uno mismo', () => {
    assert.match(detalle, /esPropio: \{ type: Boolean, default: false \}/)
    const p = detalle.slice(detalle.indexOf('<p v-if="contador'), detalle.indexOf('</p>'))
    assert.match(p, /<template v-if="puedeCambiarPrioridad"\s*>Puedes cambiar la prioridad/)
    assert.match(
      p,
      /<template v-if="!esPropio">\s+y se le avisará a \{\{ contador\.nombre \}\}<\/template/,
    )
    assert.match(pagina, /:es-propio="contadorSeleccionado\?\.id === Number\(session\.id\)"/)
  })

  it('al auxiliar no se le muestra la tarjeta «Entregas pendientes» ni se piden entregas', () => {
    assert.match(atencion, /sinAuditorias: \{ type: Boolean, default: false \}/)
    assert.match(atencion, /props\.sinAuditorias/)
    assert.match(pagina, /:sin-auditorias="session\.esAuxiliar"/)
    assert.match(
      pagina,
      /session\.esAuxiliar \? Promise\.resolve\(\[\]\) : listarEntregasCalendario\(\)/,
    )
  })
})
