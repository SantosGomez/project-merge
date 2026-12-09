// Rebanada 101: interruptor «Tiene acceso» de Seguimiento en el diálogo «Permisos».
// Apagar deja todas las secciones en sin_acceso; encender las devuelve al nivel del rol. Rol general intacto.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { nivelPorOmision, seccionesDe } from '../src/utils/permisosCatalogo.js'
import {
  cambiarAccesoSeguimiento,
  cuerpoParaGuardar,
  formularioDesdeDetalle,
  hayCambiosDePermisos,
} from '../src/utils/permisosUsuario.js'

const dialogo = readFileSync(
  fileURLToPath(new URL('../src/components/PermisosUsuarioDialog.vue', import.meta.url)),
  'utf8',
).replace(/\r\n/g, '\n')

/** Detalle de un contador; `apagado` imita lo que entrega el servidor con todas las secciones en sin_acceso. */
const detalle = (apagado = false, rol = 'contador') => ({
  modulos: [
    {
      modulo: 'seguimiento',
      rol,
      tieneAcceso: !apagado,
      secciones: seccionesDe('seguimiento').map((seccion) => {
        const delRol = nivelPorOmision('seguimiento', rol, seccion)
        const nivel = apagado ? 'sin_acceso' : delRol
        return { seccion, nivel, nivelDelRol: delRol, personalizado: nivel !== delRol }
      }),
    },
    {
      modulo: 'documentos',
      rol: 'practicante',
      tieneAcceso: true,
      secciones: seccionesDe('documentos').map((seccion) => {
        const nivel = nivelPorOmision('documentos', 'practicante', seccion)
        return { seccion, nivel, nivelDelRol: nivel, personalizado: false }
      }),
    },
  ],
})

const seguimientoDe = (form) => form.modulos.find((m) => m.modulo === 'seguimiento')

describe('cambiarAccesoSeguimiento', () => {
  it('apagar deja todas las secciones en sin_acceso, sin cambiar el rol ni Documentos', () => {
    const form = formularioDesdeDetalle(detalle())
    cambiarAccesoSeguimiento(form, false)
    const seg = seguimientoDe(form)
    assert.equal(seg.tieneAcceso, false)
    assert.equal(seg.rol, 'contador')
    assert.ok(seg.secciones.every((s) => s.nivel === 'sin_acceso'))
    assert.ok(
      seg.secciones.some((s) => s.nivelDelRol !== 'sin_acceso'),
      'conserva el nivel del rol para volver',
    )
    assert.equal(form.modulos.find((m) => m.modulo === 'documentos').tieneAcceso, true)
  })

  it('encender quita las excepciones: cada sección vuelve al nivel de su rol', () => {
    const form = formularioDesdeDetalle(detalle(true))
    form.modulos[0].secciones.find((s) => s.seccion === 'mi_trabajo').nivel = 'lectura'
    cambiarAccesoSeguimiento(form, true)
    const seg = seguimientoDe(form)
    assert.equal(seg.tieneAcceso, true)
    assert.ok(seg.secciones.every((s) => s.nivel === s.nivelDelRol))
  })
})

describe('guardado del interruptor (misma lógica de guardado)', () => {
  it('apagar manda solo las secciones que no estaban en sin_acceso, sin rol', () => {
    const original = formularioDesdeDetalle(detalle())
    const form = formularioDesdeDetalle(detalle())
    cambiarAccesoSeguimiento(form, false)
    assert.equal(hayCambiosDePermisos(original, form), true)
    const cuerpo = cuerpoParaGuardar(original, form)
    assert.equal(cuerpo.modulos.length, 1)
    const [seg] = cuerpo.modulos
    assert.equal(seg.modulo, 'seguimiento')
    assert.equal('rol' in seg, false)
    const esperadas = seccionesDe('seguimiento').filter(
      (s) => nivelPorOmision('seguimiento', 'contador', s) !== 'sin_acceso',
    )
    assert.deepEqual(
      seg.secciones.map((s) => s.seccion),
      esperadas,
    )
    assert.ok(seg.secciones.every((s) => s.nivel === 'sin_acceso'))
  })

  it('encender una cuenta apagada manda las secciones al nivel del rol', () => {
    const original = formularioDesdeDetalle(detalle(true))
    const form = formularioDesdeDetalle(detalle(true))
    cambiarAccesoSeguimiento(form, true)
    assert.equal(hayCambiosDePermisos(original, form), true)
    const [seg] = cuerpoParaGuardar(original, form).modulos
    assert.ok(seg.secciones.length > 0)
    for (const s of seg.secciones) {
      assert.equal(s.nivel, nivelPorOmision('seguimiento', 'contador', s.seccion))
    }
  })

  it('apagado y sin tocar nada no hay cambios ni cuerpo', () => {
    const original = formularioDesdeDetalle(detalle(true))
    const form = formularioDesdeDetalle(detalle(true))
    assert.equal(hayCambiosDePermisos(original, form), false)
    assert.deepEqual(cuerpoParaGuardar(original, form), { modulos: [] })
  })

  it('apagar y volver a encender sin guardar no manda nada si no había excepciones', () => {
    const original = formularioDesdeDetalle(detalle())
    const form = formularioDesdeDetalle(detalle())
    cambiarAccesoSeguimiento(form, false)
    cambiarAccesoSeguimiento(form, true)
    assert.equal(hayCambiosDePermisos(original, form), false)
    assert.deepEqual(cuerpoParaGuardar(original, form), { modulos: [] })
  })
})

describe('diálogo «Permisos»: interruptor de Seguimiento', () => {
  it('usa el interruptor con la misma lógica que Documentos', () => {
    assert.match(dialogo, /cambiarAccesoSeguimiento\(form, valor\)/)
    assert.match(dialogo, /modulo\.modulo === 'seguimiento'[^>]*class="permisos-modulo__controles"/)
  })

  it('va deshabilitado para administrador y sistemas, con su nota', () => {
    assert.match(dialogo, /esSistemas/)
    assert.match(dialogo, /:disable="guardando \|\| esAdministrador \|\| esSistemas"/)
    assert.match(dialogo, /siempre tiene acceso a Seguimiento/)
    assert.match(dialogo, /Mi Calendario/)
  })

  it('ya no dice que Seguimiento no tiene interruptor', () => {
    assert.doesNotMatch(dialogo, /Seguimiento no tiene interruptor/)
    assert.doesNotMatch(dialogo, /el acceso a ese módulo lo da su rol general/)
  })
})

describe('cuenta sin fila de Seguimiento (solo tiene Documentos)', () => {
  it('aparece apagada y, al encender, el cuerpo lleva cada sección al nivel de su rol sin mandar rol', () => {
    // El servidor la entrega apagada (tieneAcceso false, todo en sin_acceso) con el nivel del rol general.
    const original = formularioDesdeDetalle(detalle(true, 'auxiliar'))
    assert.equal(seguimientoDe(original).tieneAcceso, false)
    const form = formularioDesdeDetalle(detalle(true, 'auxiliar'))
    cambiarAccesoSeguimiento(form, true)
    const [seg] = cuerpoParaGuardar(original, form).modulos
    assert.equal('rol' in seg, false)
    assert.deepEqual(
      seg.secciones,
      seccionesDe('seguimiento')
        .filter((x) => nivelPorOmision('seguimiento', 'auxiliar', x) !== 'sin_acceso')
        .map((x) => ({ seccion: x, nivel: nivelPorOmision('seguimiento', 'auxiliar', x) })),
    )
  })
})
