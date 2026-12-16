// Rebanada 63c (frontend): el mapeo asistido. Un diálogo reutilizable «Ligar con un cliente» para casos y
// auditorías, con el aviso en «Mis casos» y en Auditorías, y el ajuste de la junta antigua.
// Pruebas de estructura (el código de los .vue); el servicio se prueba en mapeoClientesService.test.js.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')
const plantillaDe = (fuente) => fuente.split('<script')[0]

const dialogo = leer('../src/components/LigarClientesDialog.vue')
const misCasos = leer('../src/pages/MyCasesPage.vue')
const auditorias = leer('../src/pages/AuditoriasPage.vue')
const juntas = leer('../src/components/JuntaFormDialog.vue')

describe('LigarClientesDialog: un diálogo para casos y auditorías', () => {
  const plantilla = plantillaDe(dialogo)

  it('es un q-dialog con la animación de los diálogos de la app y título accesible', () => {
    assert.match(plantilla, /<q-dialog/)
    assert.match(plantilla, /transition-show="dialogo-entra"/)
    assert.match(plantilla, /transition-hide="dialogo-sale"/)
    assert.match(plantilla, /:transition-duration="220"/)
    assert.match(plantilla, /aria-labelledby="ligar-clientes-titulo"/)
    assert.match(plantilla, /Ligar con un cliente/)
  })

  it('por fila muestra el texto actual y un SelectorClienteCartera con etiqueta asociada', () => {
    assert.match(plantilla, /<SelectorClienteCartera/)
    assert.match(plantilla, /Texto actual/)
    assert.match(plantilla, /<label :for="/)
    assert.match(plantilla, /:input-id="/)
    assert.match(dialogo, /import SelectorClienteCartera from '\.\/SelectorClienteCartera\.vue'/)
  })

  it('preselecciona la primera sugerencia si la hay', () => {
    assert.match(dialogo, /sugerencias\[0\]/)
    assert.match(plantilla, /por su parecido/)
  })

  it('aclara que no cambia el texto, solo lo liga', () => {
    assert.match(plantilla, /no cambia el texto/i)
  })

  it('sin cliente que coincida pide darlo de alta en Ajustes y enlaza a «Vincular clientes» en Mi perfil', () => {
    assert.match(plantilla, /Pídele a administración que lo dé de alta en Ajustes/)
    assert.match(plantilla, /Vincular clientes/)
    assert.match(plantilla, /:to="\{ name: 'mi-perfil' \}"/)
    assert.match(plantilla, /session\.trabajaCasos/)
  })

  it('la nota sin coincidencias no dice «escribiendo en el campo»: el campo abre un diálogo', () => {
    assert.doesNotMatch(plantilla, /escribiendo en el campo/)
    assert.ok(plantilla.includes('Ábrelo con el campo y búscalo en la lista.'))
  })

  it('«Ligar» lleva clases táctiles y pide confirmación antes de guardar', () => {
    assert.match(plantilla, /label="Ligar"/)
    assert.match(plantilla, /boton-presionable/)
    assert.match(plantilla, /control-touch/)
    assert.match(dialogo, /\$q\s*\.dialog\(/)
    assert.match(dialogo, /persistent: true/)
  })

  it('tiene bandera de reentrada y avisa al padre con «ligado»', () => {
    assert.match(dialogo, /const ocupado = ref\(false\)/)
    assert.match(dialogo, /if \(ocupado\.value\) return/)
    assert.match(dialogo, /defineEmits\(\[[^\]]*'ligado'/)
  })

  it('usa el servicio del mapeo y no escribe colores sueltos', () => {
    assert.match(dialogo, /from '\.\.\/services\/mapeoClientesService\.js'/)
    assert.doesNotMatch(dialogo, /#[0-9a-fA-F]{3,8}\b/)
  })
})

describe('Avisos en «Mis casos» y en Auditorías', () => {
  it('«Mis casos» avisa cuántos casos no tienen cliente del catálogo y abre el diálogo', () => {
    assert.match(
      misCasos,
      /import LigarClientesDialog from '\.\.\/components\/LigarClientesDialog\.vue'/,
    )
    assert.match(misCasos, /sin cliente del catálogo/)
    assert.match(misCasos, /label="Ligar con un cliente"/)
    assert.match(misCasos, /listarSinCliente\('casos'\)/)
    assert.match(misCasos, /<LigarClientesDialog[^>]*tipo="casos"/s)
  })

  it('Auditorías avisa lo mismo, solo con las que creó la cuenta', () => {
    assert.match(
      auditorias,
      /import LigarClientesDialog from '\.\.\/components\/LigarClientesDialog\.vue'/,
    )
    assert.match(auditorias, /sin cliente del catálogo/)
    assert.match(auditorias, /label="Ligar con un cliente"/)
    assert.match(auditorias, /listarSinCliente\('auditorias'\)/)
    assert.match(auditorias, /<LigarClientesDialog[^>]*tipo="auditorias"/s)
  })

  it('tras ligar se relee en silencio: un fallo al releer no se presenta como fallo del guardado', () => {
    for (const fuente of [misCasos, auditorias]) {
      assert.match(fuente, /@ligado="[^"]+"/)
      assert.match(fuente, /catch \{\s*\/\/[^\n]*silencio/i)
    }
  })

  it('el aviso es un aviso con role=status', () => {
    for (const fuente of [misCasos, auditorias]) {
      assert.match(fuente, /role="status"[^>]*>[\s\S]{0,400}sin cliente del catálogo/)
    }
  })
})

describe('JuntaFormDialog: quitar el texto antiguo', () => {
  it('una junta sin cliente_id puede quitar su texto anterior y entonces manda cliente_id null', () => {
    assert.match(juntas, /Quitar el texto anterior/)
    assert.match(juntas, /textoAntiguoQuitado/)
    assert.match(juntas, /clienteAntesVisible/)
    assert.match(juntas, /:antes="clienteAntesVisible"/)
  })
})

describe('63c vuelta 2: confirmación segura, avisos al día y texto correcto', () => {
  it('la confirmación enfoca «Cancelar» para que un Enter no ligue sin querer', () => {
    assert.match(dialogo, /\$q\s*\.dialog\(\{[\s\S]*?focus: 'cancel'/)
  })

  it('un 409 avisa con un notify en lugar de quitar la fila sin mensaje', () => {
    assert.match(dialogo, /codigoHttp === 409[\s\S]{0,300}\$q\.notify/)
    assert.match(dialogo, /Ese registro ya estaba ligado; actualicé la lista/)
  })

  it('ligarRegistro vuelve a comprobar `ocupado` para que un doble clic no mande dos PUT', () => {
    assert.match(
      dialogo,
      /const ligarRegistro = async \(fila\) => \{\s*if \(ocupado\.value\) return/,
    )
  })

  it('«Mis casos» relee los casos sin cliente al guardar, al registrar y al volver a la ventana', () => {
    assert.match(
      misCasos,
      /const alGuardarEdicion = \(\) => \{[\s\S]{0,200}cargarCasosSinCliente\(\)/,
    )
    assert.match(
      misCasos,
      /const alRegistrar = async \(\) => \{[\s\S]{0,300}cargarCasosSinCliente\(\)/,
    )
    assert.match(misCasos, /const actualizarHoy = \(\) => \{[\s\S]{0,500}cargarCasosSinCliente\(\)/)
  })

  it('Auditorías relee las auditorías sin cliente al guardar, al registrar y al refrescar en silencio', () => {
    assert.match(
      auditorias,
      /const alGuardar = \(auditoria\) => \{[\s\S]{0,400}cargarAuditoriasSinCliente\(\)/,
    )
    assert.match(
      auditorias,
      /const alRegistrar = \(auditoria\) => \{[\s\S]{0,120}cargarAuditoriasSinCliente\(\)/,
    )
    assert.match(
      auditorias,
      /const refrescarEnSilencio = async \(\) => \{[\s\S]{0,400}cargarAuditoriasSinCliente\(\)/,
    )
  })

  it('el aviso concuerda en género y número y no promete cifras exactas todavía', () => {
    assert.match(auditorias, /'Lígala' : 'Lígalas'/)
    assert.match(misCasos, /'Lígalo' : 'Lígalos'/)
    for (const fuente of [misCasos, auditorias]) {
      assert.doesNotMatch(fuente, /cifras por cliente sean exactas/)
      assert.match(fuente, /al catálogo de clientes/)
    }
  })
})
