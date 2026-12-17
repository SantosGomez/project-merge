import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { pestanasDeAjustes, puedeAbrirAjustes } from '../src/utils/modulos.js'
import { ayudaDeSeccion, nombreDeSeccion, opcionesDeNivel } from '../src/utils/permisosUsuario.js'
import { nivelPorOmision, puedeRecibirSeccion } from '../src/utils/permisosCatalogo.js'
import { crearCumplimientosService } from '../src/services/cumplimientosService.js'

/*
 * Rebanada 121: pestaña «Obligaciones» de Ajustes (día límite de cada obligación de Cumplimientos). Permiso
 * `obligaciones_ajustes`: administrador y sistemas por su rol; un contador por excepción por persona.
 */

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const conPermiso = (rol, nivel = 'edicion') => ({
  rol,
  permisos: { seguimiento: { obligaciones_ajustes: nivel } },
})

describe('catálogo: la sección «obligaciones_ajustes»', () => {
  it('por omisión solo la tienen administrador y sistemas; solo el contador la recibe por excepción', () => {
    for (const rol of ['administrador', 'usuarios_de_sistema']) {
      assert.equal(nivelPorOmision('seguimiento', rol, 'obligaciones_ajustes'), 'edicion', rol)
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'obligaciones_ajustes'), false, rol)
    }
    for (const rol of ['contador', 'auxiliar', 'recepcionista', 'administrativo']) {
      assert.equal(nivelPorOmision('seguimiento', rol, 'obligaciones_ajustes'), 'sin_acceso', rol)
    }
    assert.equal(puedeRecibirSeccion('seguimiento', 'contador', 'obligaciones_ajustes'), true)
    for (const rol of ['auxiliar', 'recepcionista', 'administrativo']) {
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'obligaciones_ajustes'), false, rol)
    }
  })

  it('tiene nombre y ayuda en «Permisos», y al contador se le ofrece la excepción', () => {
    assert.equal(
      nombreDeSeccion('seguimiento', 'obligaciones_ajustes'),
      'Días límite de obligaciones (Ajustes)',
    )
    assert.match(ayudaDeSeccion('seguimiento', 'obligaciones_ajustes'), /\S/)
    const deContador = opcionesDeNivel('seguimiento', 'contador', 'obligaciones_ajustes')
    assert.ok(deContador.some((o) => o.value === 'edicion' && !o.disable))
    const deAuxiliar = opcionesDeNivel('seguimiento', 'auxiliar', 'obligaciones_ajustes')
    assert.ok(deAuxiliar.filter((o) => o.value !== 'sin_acceso').every((o) => o.disable))
  })
})

describe('quién ve «Ajustes» y la pestaña «Obligaciones»', () => {
  it('un contador con la excepción abre Ajustes y ve solo «Obligaciones»', () => {
    const sesion = conPermiso('contador')
    assert.equal(puedeAbrirAjustes('contador', sesion), true)
    assert.deepEqual(pestanasDeAjustes(sesion), {
      clientes: false,
      usuarios: false,
      obligaciones: true,
    })
  })

  it('sin la excepción (o con solo «lectura») el contador no abre Ajustes', () => {
    for (const nivel of ['sin_acceso', 'lectura']) {
      const sesion = conPermiso('contador', nivel)
      assert.equal(puedeAbrirAjustes('contador', sesion), false, nivel)
      assert.equal(pestanasDeAjustes(sesion).obligaciones, false, nivel)
    }
    assert.equal(puedeAbrirAjustes('contador', { rol: 'contador', permisos: {} }), false)
  })

  it('administrador y sistemas ven las tres pestañas; la recepcionista no ve «Obligaciones»', () => {
    for (const rol of ['administrador', 'usuarios_de_sistema']) {
      const sesion = {
        rol,
        permisos: { seguimiento: { obligaciones_ajustes: 'edicion' } },
      }
      assert.deepEqual(pestanasDeAjustes(sesion), {
        clientes: true,
        usuarios: true,
        obligaciones: true,
      })
    }
    assert.equal(pestanasDeAjustes({ rol: 'recepcionista', permisos: {} }).obligaciones, false)
  })

  it('un contador con solo «Modificar clientes» no ve «Obligaciones»', () => {
    const sesion = { rol: 'contador', permisos: { seguimiento: { clientes_ajustes: 'edicion' } } }
    assert.deepEqual(pestanasDeAjustes(sesion), {
      clientes: true,
      usuarios: false,
      obligaciones: false,
    })
  })
})

describe('servicio de las obligaciones de Ajustes', () => {
  it('lista y cambia el día con los endpoints de /ajustes/obligaciones', async () => {
    const llamadas = []
    const api = {
      get: async (ruta) => {
        llamadas.push(['get', ruta])
        return { data: { obligaciones: [{ id: 3, nombre: 'IVA mensual', dia_limite: 17 }] } }
      },
      patch: async (ruta, cuerpo) => {
        llamadas.push(['patch', ruta, cuerpo])
        return {
          data: { obligacion: { id: 3, nombre: 'IVA mensual', dia_limite: cuerpo.dia_limite } },
        }
      },
    }
    const servicio = crearCumplimientosService({ api })
    assert.deepEqual(await servicio.obtenerObligacionesConDia(), [
      { id: 3, nombre: 'IVA mensual', dia_limite: 17 },
    ])
    assert.deepEqual(await servicio.cambiarDiaLimite(3, null), {
      id: 3,
      nombre: 'IVA mensual',
      dia_limite: null,
    })
    assert.deepEqual(llamadas, [
      ['get', '/ajustes/obligaciones'],
      ['patch', '/ajustes/obligaciones/3', { dia_limite: null }],
    ])
  })

  it('una respuesta sin la forma esperada es un error', async () => {
    const api = { get: async () => ({ data: {} }), patch: async () => ({ data: {} }) }
    const servicio = crearCumplimientosService({ api })
    await assert.rejects(() => servicio.obtenerObligacionesConDia())
    await assert.rejects(() => servicio.cambiarDiaLimite(3, 5))
  })
})

describe('componente AjustesObligaciones', () => {
  // Prettier reparte el texto en varias líneas: se compara con los espacios normalizados.
  const componente = leer('../src/components/AjustesObligaciones.vue').replace(/\s+/g, ' ')

  it('usa Quasar, el texto de ayuda acordado y el servicio', () => {
    assert.match(componente, /<q-card/)
    assert.match(componente, /<q-input/)
    assert.match(componente, /<q-btn/)
    assert.match(componente, /label="Día del mes siguiente"/)
    assert.match(componente, /Es el día del mes siguiente en que vence la obligación\./)
    assert.match(
      componente,
      /Si cae en sábado o domingo se recorre al lunes\. Vacío significa que la fecha se captura a mano\./,
    )
    assert.match(
      componente,
      /El cambio aplica a las celdas que se creen desde ahora; las que ya existen conservan su fecha\./,
    )
    assert.match(componente, /obtenerObligacionesConDia/)
    assert.match(componente, /cambiarDiaLimite/)
  })

  it('el guardado tiene bandera de reentrada y el campo sin etiqueta suelta ni hexadecimales', () => {
    assert.match(componente, /guardandoId/)
    assert.match(componente, /if \(guardandoId\.value !== null\) return/)
    assert.match(componente, /control-touch/)
    assert.doesNotMatch(componente, /#[0-9a-fA-F]{3,8}\b/)
  })

  it('AjustesPage monta la pestaña «Obligaciones» y la lee de ?tab=obligaciones', () => {
    const pagina = leer('../src/pages/AjustesPage.vue')
    assert.match(pagina, /name="obligaciones"[^>]*label="Obligaciones"/)
    assert.match(pagina, /<AjustesObligaciones \/>/)
    assert.match(pagina, /'obligaciones'/)
  })
})
