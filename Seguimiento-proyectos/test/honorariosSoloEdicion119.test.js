// Rebanada 119: «Honorarios» solo admite «Sin acceso» y «Puede editar» (todas sus rutas exigen edición).
// El diálogo «Permisos» no ofrece «Solo lectura» para ella; las demás secciones no cambian.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

import {
  CATALOGO,
  SOLO_EDICION,
  admiteLectura,
  seccionesDe,
} from '../src/utils/permisosCatalogo.js'
import { etiquetaNivel, opcionesDeNivel } from '../src/utils/permisosUsuario.js'

const requerir = createRequire(import.meta.url)
const valores = (opciones) => opciones.map((o) => o.value)

describe('119: catálogo de secciones que solo admiten sin acceso o edición', () => {
  it('la copia del frontend es idéntica a la del backend', () => {
    const backend = requerir('../../Backend/src/config/permisos.js')
    assert.deepEqual(SOLO_EDICION, backend.SOLO_EDICION)
    for (const modulo of Object.keys(CATALOGO)) {
      for (const seccion of seccionesDe(modulo)) {
        assert.equal(
          admiteLectura(modulo, seccion),
          backend.admiteLectura(modulo, seccion),
          `${modulo}/${seccion}`,
        )
      }
    }
  })

  it('solo «Honorarios» y «Confirmar horas repuestas» no admiten lectura; las demás secciones la siguen admitiendo', () => {
    assert.deepEqual(SOLO_EDICION, { seguimiento: ['honorarios'], rh: ['reposiciones'] })
    assert.equal(admiteLectura('seguimiento', 'honorarios'), false)
    for (const modulo of Object.keys(CATALOGO)) {
      for (const seccion of seccionesDe(modulo)) {
        if (SOLO_EDICION[modulo]?.includes(seccion)) continue
        assert.equal(admiteLectura(modulo, seccion), true, `${modulo}/${seccion}`)
      }
    }
  })
})

describe('119: opciones del selector de nivel', () => {
  it('Honorarios ofrece solo «Sin acceso» y «Puede editar» para quien puede recibirla', () => {
    for (const rol of ['administrador', 'administrativo', 'contador']) {
      assert.deepEqual(
        valores(opcionesDeNivel('seguimiento', rol, 'honorarios')),
        ['sin_acceso', 'edicion'],
        rol,
      )
      assert.ok(
        opcionesDeNivel('seguimiento', rol, 'honorarios').every((o) => !o.disable),
        rol,
      )
    }
  })

  it('para un rol que no la puede recibir sigue activo solo el nivel de su rol, sin «Solo lectura»', () => {
    const deAuxiliar = opcionesDeNivel('seguimiento', 'auxiliar', 'honorarios')
    assert.deepEqual(valores(deAuxiliar), ['sin_acceso', 'edicion'])
    assert.deepEqual(
      deAuxiliar.filter((o) => !o.disable).map((o) => o.value),
      ['sin_acceso'],
    )
  })

  it('una excepción «lectura» ya guardada se sigue mostrando, pero no se puede volver a elegir', () => {
    const opciones = opcionesDeNivel('seguimiento', 'administrativo', 'honorarios', 'lectura')
    assert.deepEqual(valores(opciones), ['sin_acceso', 'lectura', 'edicion'])
    const lectura = opciones.find((o) => o.value === 'lectura')
    assert.equal(lectura.label, etiquetaNivel('lectura'))
    assert.equal(lectura.disable, true)
    assert.ok(opciones.filter((o) => o.value !== 'lectura').every((o) => !o.disable))
  })

  it('las demás secciones conservan sus tres opciones', () => {
    for (const [modulo, rol, seccion] of [
      ['seguimiento', 'contador', 'mi_trabajo'],
      ['seguimiento', 'contador', 'cumplimientos'],
      ['documentos', 'practicante', 'dashboard'],
      ['documentos', 'administrador', 'clientes'],
    ]) {
      assert.deepEqual(
        valores(opcionesDeNivel(modulo, rol, seccion, 'lectura')),
        ['sin_acceso', 'lectura', 'edicion'],
        seccion,
      )
    }
  })
})

describe('119: el diálogo pasa el nivel actual al selector', () => {
  it('PermisosUsuarioDialog.vue llama a opcionesDeNivel con seccion.nivel', async () => {
    const { readFileSync } = await import('node:fs')
    const fuente = readFileSync(
      new URL('../src/components/PermisosUsuarioDialog.vue', import.meta.url),
      'utf8',
    )
    assert.match(
      fuente,
      /opcionesDeNivel\(modulo\.modulo, modulo\.rol, seccion\.seccion, seccion\.nivel\)/,
    )
  })
})
