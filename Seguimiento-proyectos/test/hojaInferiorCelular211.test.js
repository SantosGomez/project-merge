/*
 * Rebanada 211: en celular los diálogos suben como hoja inferior (regla global de `app.scss`).
 * Las confirmaciones quedan centradas con la clase `dialogo-centrado` en su `q-dialog`.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'fs'
import { fileURLToPath } from 'url'

const raiz = fileURLToPath(new URL('../src/', import.meta.url))
const leer = (ruta) => readFileSync(raiz + ruta, 'utf8')

const scss = leer('css/app.scss')
const inicio = scss.indexOf('/* hoja inferior en celular */')
const fin = scss.indexOf('/* fin hoja inferior en celular */')
const css =
  inicio < 0
    ? ''
    : scss
        .slice(inicio, fin)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\s+/g, ' ')
        .trim()

/** Cada `q-dialog` de la app con su etiqueta y la clase de su tarjeta. */
const dialogos = readdirSync(raiz, { recursive: true })
  .map((ruta) => String(ruta).replaceAll('\\', '/'))
  .filter((ruta) => ruta.endsWith('.vue'))
  .flatMap((ruta) =>
    [
      ...leer(ruta).matchAll(
        /(<q-dialog\b(?:"[^"]*"|[^">])*>)\s*(?:<!--[\s\S]*?-->\s*)*<q-card\b[^>]*?\sclass="([^"]*)"/g,
      ),
    ].map(([, etiqueta, tarjeta]) => ({ ruta, etiqueta, tarjeta })),
  )

const esConfirmacion = ({ tarjeta }) =>
  /confirmar|descartar|borrar|dialogo-cierre|dialogo-confirmacion/.test(tarjeta)
const estaCentrado = ({ etiqueta }) => /\sclass="dialogo-centrado"/.test(etiqueta)

describe('Hoja inferior en celular', () => {
  it('solo aplica en pantallas de menos de 600 px', () => {
    assert.match(css, /^@media screen and \(max-width: 599\.98px\) \{/)
  })

  it('toma los diálogos normales y deja fuera confirmaciones, posiciones propias y calendarios', () => {
    assert.ok(css.includes('.q-dialog:not(.dialogo-centrado)'))
    assert.ok(css.includes('.q-dialog__inner--standard.q-dialog__inner--minimized'))
    assert.ok(css.includes(':has(> .q-card:not(.q-dialog-plugin))'))
  })

  it('la altura respeta el teclado y la pantalla visible', () => {
    assert.match(css, /max-height: calc\(var\(--q-dialog-viewport-height, 100dvh\) - 32px\)/)
  })

  it('sube desde abajo solo si la persona no pidió menos movimiento', () => {
    const conMovimiento = css.slice(css.indexOf('prefers-reduced-motion: no-preference'))
    assert.match(conMovimiento, /translateY\(100%\)/)
    assert.equal(
      css.split('translateY(100%)').length,
      conMovimiento.split('translateY(100%)').length,
    )
  })

  it('todas las confirmaciones, y solo ellas, quedan centradas', () => {
    assert.ok(dialogos.length > 60, `solo se leyeron ${dialogos.length} diálogos`)
    assert.equal(dialogos.filter(esConfirmacion).length, 14)
    for (const dialogo of dialogos) {
      assert.equal(
        estaCentrado(dialogo),
        esConfirmacion(dialogo),
        `${dialogo.ruta}: «${dialogo.tarjeta}»`,
      )
    }
  })
})
