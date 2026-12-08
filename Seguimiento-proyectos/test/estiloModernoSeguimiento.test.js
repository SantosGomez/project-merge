// Rebanada 92: estilo moderno de Honorarios (botones, acciones tonales y filtros en píldora) en Seguimiento: casos.
// Pruebas de texto sobre las vistas; las clases globales viven en app.scss (rebanadas 90 y 91).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const vista = (nombre) => leer(`../src/${nombre}`)

// Etiquetas <q-btn …> de la plantilla (sin el script), cada una como una sola cadena.
const botones = (texto) => {
  const plantilla = texto.slice(0, texto.indexOf('<script'))
  return [...plantilla.matchAll(/<q-btn\b(?:[^>"]|"[^"]*")*>/g)].map((m) =>
    m[0].replace(/\s+/g, ' '),
  )
}

const con = (texto, fragmento) => botones(texto).filter((b) => b.includes(fragmento))

const unico = (texto, fragmento) => {
  const encontrados = con(texto, fragmento)
  assert.equal(encontrados.length, 1, `se esperaba un botón con ${fragmento}`)
  return encontrados[0]
}

const claseDe = (boton) => boton.match(/\bclass="([^"]*)"/)?.[1] ?? ''

describe('botones principales y secundarios (92)', () => {
  it('«Registrar caso», «Ligar» y «Limpiar filtros» de Mis casos', () => {
    const t = vista('pages/MyCasesPage.vue')
    assert.match(claseDe(unico(t, 'label="Registrar caso"')), /\bboton-moderno\b/)
    assert.match(claseDe(unico(t, 'label="Ligar con un cliente"')), /\bboton-tonal\b/)
    const limpiar = unico(t, 'label="Limpiar filtros"')
    assert.match(claseDe(limpiar), /\bboton-tonal\b/)
    assert.doesNotMatch(limpiar, /\bcolor=/)
  })

  it('los atajos del resumen del contador son botones modernos', () => {
    const t = vista('pages/ContadorDashboardPage.vue')
    for (const etiqueta of ['Ver mis casos', 'Ver mis auxiliares', 'Ver mis auditorías']) {
      assert.match(claseDe(unico(t, `label="${etiqueta}"`)), /\bboton-moderno\b/, etiqueta)
    }
  })

  it('el dashboard del administrador usa botón moderno y tonal', () => {
    const t = vista('pages/AdminDashboardPage.vue')
    assert.match(claseDe(unico(t, 'label="Asignar caso"')), /\bboton-moderno\b/)
    assert.match(claseDe(unico(t, 'label="Asignar auditoría"')), /\bboton-moderno\b/)
    const directorio = unico(t, 'label="Ver directorio"')
    assert.match(claseDe(directorio), /\bboton-tonal\b/)
    assert.doesNotMatch(directorio, /\boutline\b/)
    assert.match(claseDe(unico(t, 'label="Reintentar"')), /\bboton-tonal\b/)
  })

  it('el formulario del caso: pie con botón moderno y tonal', () => {
    const t = vista('components/CaseFormDialog.vue')
    assert.match(claseDe(unico(t, 'label="Cancelar"')), /\bboton-tonal\b/)
    assert.match(claseDe(unico(t, 'label="Seguir editando"')), /\bboton-tonal\b/)
    assert.match(claseDe(unico(t, 'type="submit"')), /\bboton-moderno\b/)
    assert.match(claseDe(unico(t, 'label="Descartar"')), /\bboton-moderno\b/)
  })

  it('la ficha del caso cierra con botón tonal', () => {
    const t = vista('components/CasoDetalleDialog.vue')
    assert.match(claseDe(unico(t, 'label="Cerrar"')), /\bboton-tonal\b/)
  })

  it('el alta de usuario: Cancelar tonal sin color y guardar moderno', () => {
    const t = vista('components/NewUserDialog.vue')
    const cancelar = unico(t, 'label="Cancelar"')
    assert.match(claseDe(cancelar), /\bboton-tonal\b/)
    assert.doesNotMatch(cancelar, /\bcolor=/)
    assert.match(claseDe(unico(t, 'type="submit"')), /\bboton-moderno\b/)
  })

  it('«Limpiar filtros» de la barra de filtros es tonal', () => {
    const t = vista('components/FiltrosCasos.vue')
    const limpiar = unico(t, 'label="Limpiar filtros"')
    assert.match(claseDe(limpiar), /\bboton-tonal\b/)
    assert.doesNotMatch(limpiar, /\bcolor=/)
  })
})

describe('acciones de fila tonales (92)', () => {
  it('CasoItem: Ver, Pasar a… y Editar son tonales de información, sin color ni contorno', () => {
    const t = vista('components/CasoItem.vue')
    for (const etiqueta of ['Ver', 'Pasar a…', 'Editar']) {
      const b = unico(t, `label="${etiqueta}"`)
      assert.match(claseDe(b), /\baccion-tonal accion-tonal--info\b/, etiqueta)
      assert.doesNotMatch(b, /\bcolor=/, etiqueta)
      assert.doesNotMatch(b, /\boutline\b/, etiqueta)
    }
  })

  it('CasoItem conserva la estrella de «Importante» con su propio color', () => {
    const t = vista('components/CasoItem.vue')
    const estrella = con(t, 'caso-item__estrella-boton')[0]
    assert.doesNotMatch(claseDe(estrella), /accion-tonal/)
    assert.match(estrella, /dg-importante/)
  })

  it('el directorio: cada acción de fila es tonal de información', () => {
    const t = vista('pages/CountersDirectoryPage.vue')
    const etiquetas = [
      'Ver casos importantes',
      'Contador que apoya',
      'Agendar junta',
      'Permisos',
      'Editar',
      'Restablecer contraseña',
    ]
    for (const etiqueta of etiquetas) {
      const encontrados = con(t, `label="${etiqueta}"`)
      assert.ok(encontrados.length >= 2, `${etiqueta}: tabla y tarjeta`)
      for (const b of encontrados) {
        assert.match(claseDe(b), /\baccion-tonal accion-tonal--info\b/, etiqueta)
        assert.doesNotMatch(b, /\bcolor=/, etiqueta)
      }
    }
  })

  it('el directorio: «Nuevo usuario» moderno; «Reintentar» y «Limpiar filtros» tonales', () => {
    const t = vista('pages/CountersDirectoryPage.vue')
    assert.match(claseDe(unico(t, 'label="Nuevo usuario"')), /\bboton-moderno\b/)
    assert.match(claseDe(unico(t, 'label="Reintentar"')), /\bboton-tonal\b/)
    assert.match(claseDe(unico(t, 'label="Limpiar filtros"')), /\bboton-tonal\b/)
  })

  it('Mi equipo: «Registrar caso» de cada auxiliar es tonal de información', () => {
    const t = vista('components/MiEquipo.vue')
    const b = unico(t, 'label="Registrar caso"')
    assert.match(claseDe(b), /\baccion-tonal accion-tonal--info\b/)
    assert.doesNotMatch(b, /\bcolor=/)
  })

  it('Mis auxiliares: «Quitar» es tonal de error y los demás botones son modernos o tonales', () => {
    const t = vista('pages/ContadorAuxiliaresPage.vue')
    const quitar = con(t, 'label="Quitar"')
    assert.equal(quitar.length, 2)
    for (const b of quitar) {
      assert.match(claseDe(b), /\baccion-tonal accion-tonal--error\b/)
      assert.doesNotMatch(b, /\bcolor=/)
    }
    // Los botones con contorno del encabezado de cada tarjeta del perfil conservan su estilo propio.
    for (const etiqueta of ['Agregar auxiliar', 'Cambiar contraseña']) {
      assert.match(unico(t, 'label="' + etiqueta + '"'), /\boutline\b/, etiqueta)
    }
    const vincular = con(t, 'label="Vincular clientes"')
    assert.equal(vincular.length, 2)
    assert.ok(vincular.some((b) => /\boutline\b/.test(b)))
    assert.ok(vincular.some((b) => /\bboton-moderno\b/.test(claseDe(b))))
  })
})

describe('filtros del directorio en píldora (92)', () => {
  const t = vista('pages/CountersDirectoryPage.vue')
  const selectDe = (modelo) => {
    const modeloEn = t.indexOf(`v-model="${modelo}"`)
    const inicio = modeloEn < 0 ? -1 : t.lastIndexOf('<q-select', modeloEn)
    return inicio < 0 ? '' : t.slice(inicio, t.indexOf('</q-select>', inicio))
  }
  const esc = (texto) => texto.replace('.', '\\.')

  for (const [modelo, prefijo, todos, quitar] of [
    ['filtros.rol', 'Rol:', 'TODOS_LOS_ROLES', 'Quitar el filtro de rol'],
    ['filtros.modulo', 'Módulo:', 'TODOS_LOS_MODULOS', 'Quitar el filtro de módulo'],
  ]) {
    it(`${modelo} es un filtro en píldora con «×» y tooltip cerrado con el menú`, () => {
      const s = selectDe(modelo)
      assert.ok(s, 'select encontrado')
      assert.match(s, /\bfiltro-pildora\b/)
      assert.match(s, new RegExp(`prefix="${prefijo}"`))
      assert.match(s, new RegExp(`filtro-pildora--activo': ${esc(modelo)} !== ${todos}`))
      assert.match(s, new RegExp(`:hide-dropdown-icon="${esc(modelo)} !== ${todos}"`))
      assert.match(s, new RegExp(`aria-label="${quitar}"`))
      assert.match(s, new RegExp(`@click\\.stop\\.prevent="${esc(modelo)} = ${todos}"`))
      assert.match(s, /@mousedown\.stop/)
      assert.match(s, /@touchstart\.stop/)
      assert.match(s, /filtro-pildora__quitar/)
      assert.match(s, /<q-tooltip v-if="!selectorAbierto"/)
      assert.doesNotMatch(s, /\blabel="(Rol|Módulo)"/)
    })
  }

  it('cada filtro tiene su etiqueta sr-only enlazada con for', () => {
    assert.match(t, /<label for="directorio-filtro-rol" class="sr-only">Rol<\/label>/)
    assert.match(
      t,
      /<label[^>]*for="directorio-filtro-modulo" class="sr-only"\s*>Módulo\s*<\/label\s*>/,
    )
    assert.match(selectDe('filtros.rol'), /for="directorio-filtro-rol"/)
    assert.match(selectDe('filtros.modulo'), /for="directorio-filtro-modulo"/)
  })
})
