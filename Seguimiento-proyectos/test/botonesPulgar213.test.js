import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// Rebanada 213: en celular, el botón de crear va abajo y los iconos de fecha y hora miden 44 px.
const src = fileURLToPath(new URL('../src', import.meta.url))
const leer = (ruta) => readFileSync(path.join(src, ruta), 'utf8').replace(/\r\n/g, '\n')

const vistas = (carpeta) =>
  readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = path.join(carpeta, e.name)
    if (e.isDirectory()) return vistas(ruta)
    return e.name.endsWith('.vue') ? [ruta] : []
  })
const ETIQUETA_BOTON = /<q-btn\b(?:"[^"]*"|[^">])*>/g

describe('Botón de crear al alcance del pulgar (213)', () => {
  const pantallas = [
    ['pages/MyCasesPage.vue', 'Registrar caso'],
    ['pages/AdminDashboardPage.vue', 'Asignar caso'],
    ['pages/AdminDashboardPage.vue', 'Asignar auditoría'],
    ['pages/HonorariosPage.vue', 'Agregar honorario'],
    ['pages/ProyectosPage.vue', 'Nuevo proyecto'],
    ['modulos/rh/pages/MisSolicitudesPage.vue', 'Pedir permiso'],
    ['components/AjustesClientes.vue', 'Nuevo cliente'],
  ]
  for (const [ruta, etiqueta] of pantallas) {
    it(`${ruta}: «${etiqueta}» flota en celular y el de arriba solo sale desde 600 px`, () => {
      const fuente = leer(ruta)
      assert.match(fuente, new RegExp(`<BotonFlotante\\b[^>]*etiqueta="${etiqueta}"`))
      const deArriba = (fuente.match(ETIQUETA_BOTON) ?? []).find(
        (b) => b.includes(`label="${etiqueta}"`) && /\bgt-xs\b/.test(b),
      )
      assert.ok(deArriba, 'el botón de arriba se oculta en celular')
    })
  }

  it('donde hay más de una cosa por crear, el botón lleva el texto visible', () => {
    for (const ruta of [
      'pages/AdminDashboardPage.vue',
      'modulos/rh/pages/MisSolicitudesPage.vue',
    ]) {
      const botones = leer(ruta).match(/<BotonFlotante\b(?:"[^"]*"|[^">])*>/g) ?? []
      assert.ok(botones.length > 0, ruta)
      for (const boton of botones) {
        assert.match(boton, /con-texto/, ruta)
      }
    }
  })

  it('el componente solo sale en celular, tiene nombre accesible y deja aire al final', () => {
    const fuente = leer('components/BotonFlotante.vue')
    assert.match(fuente, /<q-page-sticky class="lt-sm/)
    assert.match(fuente, /:aria-label="etiqueta"/)
    assert.match(fuente, /class="boton-flotante__aire lt-sm"/)
  })
})

describe('Iconos de fecha, hora y ayuda de 44 px (213)', () => {
  it('todo botón de calendario o reloj dentro de un campo lleva control-touch', () => {
    const botones = vistas(src).flatMap((ruta) =>
      (readFileSync(ruta, 'utf8').match(ETIQUETA_BOTON) ?? [])
        .filter((b) => /icon="(event|schedule)"/.test(b) && /\bdense\b/.test(b))
        .map((b) => [path.basename(ruta), b]),
    )
    assert.ok(botones.length >= 27, `se encontraron ${botones.length}`)
    const chicos = botones.filter(([, b]) => !/control-touch/.test(b)).map(([ruta]) => ruta)
    assert.deepEqual(chicos, [])
  })

  it('la ayuda del vencimiento mide 44 px y no se pega al calendario', () => {
    const fuente = leer('components/CaseFormDialog.vue')
    const regla = fuente.match(/\.registro-caso__ayuda-icono \{([^}]*)\}/)?.[1] ?? ''
    assert.match(regla, /width: 44px/)
    assert.match(regla, /height: 44px/)
  })
})
