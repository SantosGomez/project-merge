// Rebanada 94: estilo moderno de Honorarios en Recepción de documentos (botones, acciones de fila y
// filtros en píldora). Solo presentación: estas pruebas fijan las clases y el marcado del filtro.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const leer = (ruta) => fs.readFileSync(new URL(ruta, import.meta.url), 'utf8')
const DASHBOARD = leer('./DashboardPage.vue')
const DIRECCIONAMIENTO = leer('./DireccionamientoPage.vue')
const INDEX = leer('./IndexPage.vue')
const CLIENTES = leer('./ClientesPage.vue')
const SEGUIMIENTO = leer('./SeguimientoPage.vue')
const ENTREGA_CLIENTE = leer('../components/EntregaClienteDialog.vue')
const AUTOLLENADO = leer('../components/AutollenadoDialogo.vue')
const PANEL_CLIENTE = leer('../components/EntregasClientePanel.vue')
const EXPEDIENTE = leer('../components/ExpedienteClienteDialog.vue')

// Devuelve el <q-btn …> (apertura hasta su cierre) que contiene la marca.
function boton(fuente, marca) {
  const i = fuente.indexOf(marca)
  assert.notEqual(i, -1, `no se encontró «${marca}»`)
  const ini = fuente.lastIndexOf('<q-btn', i)
  const fin = fuente.indexOf('</q-btn>', i)
  const finAutocierre = fuente.indexOf('/>', i)
  return fuente.slice(
    ini,
    fin === -1 ? finAutocierre : Math.min(fin, finAutocierre === -1 ? fin : finAutocierre) + 2,
  )
}

function select(fuente, modelo) {
  const i = fuente.indexOf(modelo)
  assert.notEqual(i, -1, `no se encontró «${modelo}»`)
  return fuente.slice(fuente.lastIndexOf('<q-select', i), fuente.indexOf('</q-select>', i))
}

describe('Documentos — filtros en píldora', () => {
  const filtros = [
    ['Dashboard · Estado', DASHBOARD, ':model-value="filtroEstado"', 'Quitar el filtro de estado'],
    ['Dashboard · Tipo', DASHBOARD, ':model-value="filtroTipo"', 'Quitar el filtro de tipo'],
    [
      'Direccionamiento · Cliente',
      DIRECCIONAMIENTO,
      ':model-value="filtroCliente"',
      'Quitar el filtro de cliente',
    ],
    [
      'Direccionamiento · Contador',
      DIRECCIONAMIENTO,
      ':model-value="filtroContador"',
      'Quitar el filtro de contador',
    ],
  ]
  for (const [nombre, fuente, modelo, quitar] of filtros) {
    test(`${nombre} es un filtro-pildora completo`, () => {
      const s = select(fuente, modelo)
      assert.match(s, /class="[^"]*filtro-pildora/)
      assert.doesNotMatch(s, /selector-moderno/)
      assert.match(s, /'filtro-pildora--activo':/)
      assert.match(s, /prefix="[^"]+:"/)
      assert.match(s, /:hide-dropdown-icon=/)
      assert.match(s, /@update:model-value="\(v\) => \(\w+ = v \?\? (null|'Todos')\)"/)
      assert.doesNotMatch(s, /\sclearable/)
      assert.match(s, /@popup-show="menu\w+Abierto = true"/)
      assert.match(s, /@popup-hide="menu\w+Abierto = false"/)
      assert.match(s, /<q-tooltip v-if="!menu\w+Abierto"/)
      assert.match(s, /for="[^"]+"/)
      assert.ok(s.includes(`aria-label="${quitar}"`), `falta la × «${quitar}»`)
      assert.match(s, /filtro-pildora__quitar control-touch boton-presionable/)
      assert.match(s, /@click\.stop\.prevent=/)
      assert.match(s, /@mousedown\.stop/)
      assert.match(s, /@touchstart\.stop/)
      assert.match(s, /Quita este filtro y muestra todos/)
    })
  }

  test('cada filtro tiene su <label class="sr-only">', () => {
    assert.equal((DASHBOARD.match(/<label[^>]*class="sr-only"/g) || []).length, 2)
    assert.equal((DIRECCIONAMIENTO.match(/<label[^>]*class="sr-only"/g) || []).length, 2)
  })
})

describe('Documentos — botones modernos', () => {
  test('Dashboard: acciones de fila tonales (ver = info, cambiar estado = info)', () => {
    for (const marca of [
      'Ver detalle del documento ${props.row.folio}',
      'Cambiar estado contable de ${props.row.folio}',
    ]) {
      const bloques = [...DASHBOARD.matchAll(/<q-btn[\s\S]*?<\/q-btn>/g)]
        .map((m) => m[0])
        .filter((b) => b.includes(marca))
      assert.equal(bloques.length, 2, `${marca}: tarjeta y tabla`)
      for (const b of bloques) {
        assert.match(b, /accion-tonal accion-tonal--info/)
        assert.doesNotMatch(b, /\scolor=/)
      }
    }
  })

  test('Dashboard: diálogos con boton-moderno y boton-tonal', () => {
    assert.match(boton(DASHBOARD, 'label="Cambiar estado"'), /boton-moderno/)
    assert.match(boton(DASHBOARD, 'label="Guardar estado"'), /boton-moderno/)
    assert.match(boton(DASHBOARD, 'label="Cancelar"'), /boton-tonal/)
    assert.match(boton(DASHBOARD, 'label="Cerrar"'), /boton-tonal/)
    assert.match(boton(DASHBOARD, 'label="Nueva Recepción"'), /boton-moderno/)
    assert.match(boton(DASHBOARD, 'label="Actualizar"'), /boton-tonal/)
  })

  test('Direccionamiento: acciones de fila y pies de diálogo', () => {
    const entregar = boton(DIRECCIONAMIENTO, 'icon="draw"')
    assert.match(entregar, /accion-tonal accion-tonal--exito/)
    assert.doesNotMatch(entregar, /\scolor=/)
    const ver = boton(DIRECCIONAMIENTO, 'icon="visibility"')
    assert.match(ver, /accion-tonal accion-tonal--info/)
    assert.doesNotMatch(ver, /\scolor=/)
    assert.match(boton(DIRECCIONAMIENTO, 'label="Cancelar"'), /boton-tonal/)
    assert.match(
      boton(DIRECCIONAMIENTO, 'label="Confirmar Entrega y Generar Constancia"'),
      /boton-moderno/,
    )
    assert.match(boton(DIRECCIONAMIENTO, 'label="Seguir firmando"'), /boton-tonal/)
    assert.match(boton(DIRECCIONAMIENTO, 'label="Descartar firmas"'), /boton-moderno/)
    assert.match(boton(DIRECCIONAMIENTO, 'label="Imprimir Relación"'), /boton-moderno/)
    assert.match(boton(DIRECCIONAMIENTO, 'label="Actualizar"'), /boton-tonal/)
  })

  test('Recepción: Registrar es boton-moderno; Limpiar y Cerrar, boton-tonal', () => {
    assert.match(boton(INDEX, 'label="Registrar y generar acuse"'), /boton-moderno/)
    assert.match(boton(INDEX, 'label="Limpiar"'), /boton-tonal/)
    assert.match(boton(INDEX, 'label="Cerrar"'), /boton-tonal/)
  })

  test('Clientes: acciones de fila tonales y Exportar con boton-tonal', () => {
    const exp = boton(CLIENTES, 'icon="folder_open"')
    assert.match(exp, /accion-tonal accion-tonal--info/)
    assert.doesNotMatch(exp, /\scolor=/)
    const rec = boton(CLIENTES, 'icon="send"')
    assert.match(rec, /accion-tonal accion-tonal--info/)
    assert.doesNotMatch(rec, /\scolor=/)
    assert.match(boton(CLIENTES, 'label="Exportar Reporte"'), /boton-tonal/)
  })

  test('Seguimiento: Consultar es boton-moderno; descargar archivo, acción tonal', () => {
    assert.match(boton(SEGUIMIENTO, 'label="Consultar"'), /boton-moderno/)
    const d = boton(SEGUIMIENTO, 'aria-label="Descargar archivo"')
    assert.match(d, /accion-tonal accion-tonal--info/)
    assert.doesNotMatch(d, /\scolor=/)
  })

  test('Entrega al cliente: diálogo y panel', () => {
    assert.match(boton(ENTREGA_CLIENTE, 'label="Cancelar"'), /boton-tonal/)
    assert.match(boton(ENTREGA_CLIENTE, 'label="Confirmar entrega"'), /boton-moderno/)
    assert.match(boton(ENTREGA_CLIENTE, 'label="Seguir capturando"'), /boton-tonal/)
    assert.match(boton(ENTREGA_CLIENTE, 'label="Descartar"'), /boton-moderno/)
    const e = boton(PANEL_CLIENTE, 'icon="how_to_reg"')
    assert.match(e, /accion-tonal accion-tonal--exito/)
    assert.doesNotMatch(e, /\scolor=/)
    assert.match(boton(PANEL_CLIENTE, 'label="Descargar acuse"'), /boton-tonal/)
    assert.match(boton(PANEL_CLIENTE, 'label="Cerrar"'), /boton-moderno/)
  })

  test('Autollenado y expediente', () => {
    assert.match(boton(AUTOLLENADO, 'label="Cancelar"'), /boton-tonal/)
    assert.match(boton(AUTOLLENADO, 'label="Repetir en el formulario"'), /boton-moderno/)
    assert.match(boton(EXPEDIENTE, 'label="Cerrar"'), /boton-tonal/)
  })

  test('los botones de firma y el acuse PDF no se tocan', () => {
    const estilo = /boton-(moderno|tonal)|accion-tonal/
    assert.doesNotMatch(boton(INDEX, 'label="Borrar firma"'), estilo)
    assert.doesNotMatch(boton(ENTREGA_CLIENTE, 'label="Limpiar"'), estilo)
    assert.doesNotMatch(leer('../components/AcuseImprimir.vue'), /boton-moderno|boton-tonal/)
  })
})
