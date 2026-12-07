/*
 * Rebanada 80: detalles visuales. Pruebas de texto sobre las fuentes (el repo no monta componentes).
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

describe('Directorio de usuarios entre 600 y 1024 px', () => {
  const pagina = leer('../src/pages/CountersDirectoryPage.vue')

  it('la columna Correo se oculta bajo 1024 px', () => {
    // El objeto de la columna, escrito en una o en varias líneas.
    const columna = pagina.match(/\{\s*name: 'correo',[^}]*\}/)?.[0] ?? ''
    assert.match(columna, /classes: 'directory-cell gt-sm'/)
    assert.match(columna, /headerClasses: 'gt-sm'/)
  })

  it('el nombre no se parte a media palabra: solo rompe si una palabra no cabe en la columna', () => {
    assert.match(pagina, /<span class="directory-cell__nombre">\{\{ props\.value \}\}<\/span>/)
    assert.match(
      pagina,
      /@media \(min-width: 768px\) \{\s*\.directory-cell__nombre \{[^}]*overflow-wrap: break-word/,
    )
  })

  it('el correo sale en gris bajo el nombre solo entre 600 y 1024 px', () => {
    const celda =
      pagina.match(/<template #body-cell-nombre="props">[\s\S]*?<\/template>/)?.[0] ?? ''
    assert.ok(celda, 'falta la celda de nombre')
    assert.match(celda, /props\.value/)
    assert.match(celda, /class="[^"]*text-dg-texto-tenue[^"]*gt-xs[^"]*lt-md[^"]*"/)
    assert.match(celda, /props\.row\.correo/)
  })
})

describe('Píldoras del Rol entre 600 y 768 px', () => {
  const pagina = leer('../src/pages/CountersDirectoryPage.vue')

  it('parten su texto en dos líneas solo en ese rango', () => {
    const css =
      pagina.match(
        /@media \(min-width: 600px\) and \(max-width: 767\.98px\) \{[\s\S]*?\n\}/,
      )?.[0] ?? ''
    assert.ok(css, 'falta el bloque de 600 a 768 px')
    assert.match(css, /\.directory-modulos__bajo-rol :deep\(\.q-chip\)[^}]*height: auto/)
    assert.match(
      css,
      /\.directory-modulos__bajo-rol :deep\(\.q-chip__content \.ellipsis\)[^}]*white-space: normal/,
    )
  })
})

describe('Diálogo Permisos en celular', () => {
  const dialogo = leer('../src/components/PermisosUsuarioDialog.vue')

  it('Restablecer ocupa su propia fila y Cancelar y Guardar quedan juntos a la derecha', () => {
    assert.match(
      dialogo,
      /label="Restablecer según el rol"[\s\S]*?class="[^"]*permisos-dialogo__restablecer/,
    )
    const css = dialogo.match(/@media \(max-width: 599\.98px\) \{[\s\S]*?\n\}/)?.[0] ?? ''
    assert.ok(css, 'falta el bloque para celular')
    assert.match(css, /\.permisos-dialogo__acciones[^}]*justify-content: flex-end/)
    assert.match(css, /\.permisos-dialogo__restablecer[^}]*flex: 1 0 100%/)
  })
})

describe('Odómetro', () => {
  const rodante = leer('../src/components/ContadorRodante.vue')

  it('los dígitos que ruedan no se seleccionan', () => {
    const regla = rodante.match(/\.contador-rodante__visible \{[^}]*\}/)?.[0] ?? ''
    assert.match(regla, /user-select: none/)
  })

  it('al copiar una selección con la cifra, el portapapeles recibe la cifra real', () => {
    assert.match(rodante, /@copy="alCopiar"/)
    assert.match(rodante, /clipboardData\.setData\('text\/plain'/)
    assert.match(rodante, /preventDefault\(\)/)
  })

  it('sin texto seleccionado (cursor dentro del número) no toca el portapapeles', () => {
    assert.match(rodante, /seleccion\.isCollapsed/)
  })
})

describe('SeccionAnimada', () => {
  const fuente = leer('../src/modulos/documentos/components/SeccionAnimada.vue')

  it('dura 0.5 s con desenfoque de 6 px y el comentario lo dice', () => {
    assert.ok(fuente.includes(':duration="0.5"'))
    assert.ok(fuente.includes(':blur="6"'))
    assert.match(fuente, /desenfoque de 6px/)
    assert.match(fuente, /0\.5 s/)
  })
})
