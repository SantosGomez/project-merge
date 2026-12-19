// Rebanada 126: SelectorClienteCartera, el selector de Recepción (diálogo con tarjetas) con la cartera por rol
// de /clientes/elegibles, el alta provisional y la misma API pública que SelectorCliente.
// Lógica pura con node --test y pruebas de estructura del código de los .vue; sin red.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  LIMITE_CARTERA,
  nombreParaAgregar,
  opcionesDeCartera,
} from '../src/utils/selectorClienteCartera.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')
const plantillaDe = (fuente) => fuente.split('<script')[0]
const sinComentarios = (fuente) =>
  fuente.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')

const nuevo = leer('../src/components/SelectorClienteCartera.vue')
const dialogo = leer('../src/modulos/documentos/components/SelectorClienteDialogo.vue')

describe('opcionesDeCartera: de elegibles a opciones del diálogo', () => {
  it('convierte {id, clave, nombre} en opciones de Recepción, ordenadas por clave y sin clave al final', () => {
    const opciones = opcionesDeCartera(
      [
        { id: 7, clave: null, nombre: 'Zeta' },
        { id: 2, clave: '0020', nombre: 'Beta' },
        { id: 1, clave: '0003', nombre: 'Alfa' },
      ],
      null,
    )
    assert.deepEqual(
      opciones.map((o) => [o.value, o.clave, o.razonSocial, o.label]),
      [
        [1, '0003', 'Alfa', '0003 · Alfa'],
        [2, '0020', 'Beta', '0020 · Beta'],
        [7, null, 'Zeta', 'Zeta'],
      ],
    )
    assert.equal(opciones[0].rfc, null)
  })

  it('agrega la opción actual si ya no es elegible, y no la repite si sí viene', () => {
    const lista = [{ id: 1, clave: '0003', nombre: 'Alfa' }]
    const conActual = opcionesDeCartera(lista, { id: 9, nombre: 'Baja SA' })
    assert.deepEqual(
      conActual.map((o) => o.value),
      [1, 9],
    )
    assert.equal(conActual[1].razonSocial, 'Baja SA')
    assert.equal(conActual[1].clave, null)
    assert.equal(opcionesDeCartera(lista, { id: 1, nombre: 'Alfa' }).length, 1)
  })

  it('con listas vacías o nulas devuelve una lista vacía', () => {
    assert.deepEqual(opcionesDeCartera(null, null), [])
    assert.deepEqual(opcionesDeCartera([], undefined), [])
  })
})

describe('nombreParaAgregar: cuándo se ofrece el alta provisional', () => {
  const opciones = opcionesDeCartera(
    [
      { id: 1, clave: '0003', nombre: 'Comercializadora Aurora' },
      { id: 2, clave: null, nombre: 'Ñandú y Asociados' },
    ],
    null,
  )

  it('devuelve el texto escrito, sin espacios a los extremos', () => {
    assert.equal(nombreParaAgregar(opciones, '  Taller Nuevo  '), 'Taller Nuevo')
  })

  it('no ofrece alta con texto vacío', () => {
    assert.equal(nombreParaAgregar(opciones, ''), null)
    assert.equal(nombreParaAgregar(opciones, '   '), null)
    assert.equal(nombreParaAgregar(opciones, null), null)
  })

  it('no ofrece alta si ya hay un cliente con ese nombre, sin acentos, mayúsculas ni espacios de más', () => {
    assert.equal(nombreParaAgregar(opciones, 'comercializadora   AURORA'), null)
    assert.equal(nombreParaAgregar(opciones, 'NANDU Y ASOCIADOS'), null)
    assert.equal(nombreParaAgregar(opciones, 'Comercializadora'), 'Comercializadora')
  })
})

describe('tope de la cartera', () => {
  it('pide hasta 1000 clientes, el máximo de la API (la cartera de un administrador pasa de 200)', () => {
    assert.equal(LIMITE_CARTERA, 1000)
  })
})

describe('SelectorClienteCartera: API pública (heredada del selector anterior, ya borrado)', () => {
  const propsDe = (fuente) => {
    const bloque = fuente.match(/defineProps\(\{([\s\S]*?)\n\}\)/)[1]
    return [...bloque.matchAll(/^ {2}(\w+): \{/gm)].map((m) => m[1])
  }

  it('tiene las mismas props, los mismos emits y expone focus', () => {
    assert.deepEqual(propsDe(nuevo), [
      'modelValue',
      'actual',
      'antes',
      'inputId',
      'placeholder',
      'error',
      'requerido',
      'limpiable',
      'describedBy',
      'ayudaSinResultados',
      'permitirAlta',
      'servicio',
    ])
    assert.match(nuevo, /defineEmits\(\['update:modelValue', 'elegido'\]\)/)
    assert.match(nuevo, /defineExpose\(\{ focus \}\)/)
    // Mismos tipos y valores por omisión de las props visibles.
    for (const trozo of [
      /modelValue: \{\s*type: Number,\s*default: null/,
      /inputId: \{\s*type: String,\s*required: true/,
      /placeholder: \{\s*type: String,\s*default: 'Busca y elige un cliente'/,
      /permitirAlta: \{\s*type: Boolean,\s*default: true/,
      /servicio: \{\s*type: Object,\s*default: null/,
    ]) {
      assert.match(nuevo, trozo)
    }
  })

  it('el campo es de solo lectura con la etiqueta enlazada por for, y se abre con clic, Enter y Espacio', () => {
    const plantilla = plantillaDe(nuevo)
    assert.match(plantilla, /<q-input[\s\S]*?:for="inputId"/)
    assert.match(plantilla, /readonly/)
    assert.match(plantilla, /:aria-required="requerido \? 'true' : 'false'"/)
    assert.match(plantilla, /:aria-describedby="describedBy"/)
    assert.match(plantilla, /:error-message="error"/)
    for (const evento of [
      '@click="abrir"',
      '@keydown.enter.prevent="abrir"',
      '@keydown.space.prevent="abrir"',
    ]) {
      assert.ok(plantilla.includes(evento), `falta ${evento}`)
    }
  })

  it('abre el diálogo de Recepción con la cartera, sin grupos, y elige con @elegir', () => {
    const plantilla = plantillaDe(nuevo)
    assert.match(
      nuevo,
      /import SelectorClienteDialogo from '@\/modulos\/documentos\/components\/SelectorClienteDialogo\.vue'/,
    )
    assert.match(plantilla, /<SelectorClienteDialogo/)
    assert.match(plantilla, /:clientes="opciones"/)
    assert.match(plantilla, /:grupos="\[\]"/)
    assert.match(plantilla, /@elegir="alElegir"/)
  })

  it('carga toda la cartera de una vez con el tope de la API, no con 50', () => {
    assert.match(nuevo, /buscarClientesElegibles \?\? buscarClientesElegibles/)
    assert.match(nuevo, /buscar\(\{ limite: LIMITE_CARTERA \}\)/)
    assert.doesNotMatch(nuevo, /limite: 50|LIMITE_ELEGIBLES\b/)
  })

  it('si la carga falla avisa con «Reintentar» y no abre el diálogo', () => {
    const plantilla = plantillaDe(nuevo)
    assert.ok(plantilla.includes('No se pudo cargar la lista de clientes'))
    assert.match(plantilla, /label="Reintentar"/)
    assert.match(plantilla, /role="alert"/)
    assert.match(nuevo, /errorCarga/)
  })

  it('el alta provisional usa crearClienteProvisional, con los textos y el 409 del selector anterior', () => {
    const plantilla = plantillaDe(nuevo)
    assert.match(plantilla, /permitir-agregar/)
    assert.match(plantilla, /:agregar-cliente="agregarProvisional"/)
    assert.match(nuevo, /crearClienteProvisional/)
    assert.ok(nuevo.includes('Se agregó «${cliente.nombre}» como cliente nuevo.'))
    assert.ok(nuevo.includes('Administración lo completará en el catálogo.'))
    assert.ok(nuevo.includes('No se pudo agregar el cliente.'))
    assert.ok(nuevo.includes('error.mensaje ?? '))
    assert.ok(nuevo.includes('Revisa tu conexión e inténtalo de nuevo.'))
  })

  it('el estado sin resultados conserva las ayudas de Mi perfil y de Ajustes del selector anterior', () => {
    const plantilla = plantillaDe(nuevo)
    assert.match(plantilla, /#sin-resultados/)
    assert.ok(plantilla.includes('Pídele a administración que lo dé de alta en Ajustes'))
    assert.match(plantilla, /<router-link :to="\{ name: 'mi-perfil' \}"/)
    assert.ok(plantilla.includes('«Vincular clientes»'))
    assert.match(plantilla, /v-else-if="session\.trabajaCasos"/)
    assert.match(plantilla, /ayudaSinResultados/)
  })

  it('un contador sin texto escrito ve «Si no existe, pídele a administración…» tras la ayuda de Mi perfil, como en el selector anterior', () => {
    const plantilla = plantillaDe(nuevo)
    const rama = plantilla.slice(plantilla.indexOf('v-else-if="session.trabajaCasos"'))
    const aviso = rama.slice(0, rama.indexOf('</span>'))
    assert.match(aviso, /con «Vincular clientes»/)
    assert.match(
      aviso,
      /<template v-if="!termino">\s*Si no existe, pídele a administración que lo dé de alta en Ajustes\.\s*<\/template>/,
    )
  })

  it('«Antes: …», «Cambiar», quitar cliente (limpiable) y la opción actual', () => {
    const plantilla = plantillaDe(nuevo)
    assert.match(plantilla, /<p v-if="antes"[^>]*>\s*Antes: \{\{ antes \}\}/)
    assert.match(plantilla, /label="Cambiar"/)
    assert.match(plantilla, /v-if="limpiable && modelValue !== null"/)
    assert.match(plantilla, /aria-label="Quitar el cliente"/)
    assert.match(nuevo, /opcionesDeCartera\(elegibles\.value, opcionActual\.value\)/)
  })

  it('al elegir emite el id y la opción {id, clave, nombre}; quitar emite null en ambos', () => {
    assert.match(nuevo, /emit\('update:modelValue', id \?\? null\)/)
    assert.match(nuevo, /emit\('elegido', opcion\)/)
  })

  it('al cerrar el diálogo devuelve el foco al campo', () => {
    assert.match(nuevo, /nextTick/)
    assert.match(nuevo, /campo\.value\?\.focus\(\)/)
  })

  it('no usa colores sueltos ni tooltips en el campo ni en el botón con etiqueta', () => {
    assert.doesNotMatch(nuevo, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(plantillaDe(nuevo), /label="Cambiar"[^>]*>\s*<q-tooltip/)
  })
})

describe('SelectorClienteDialogo: extensión opcional del alta provisional', () => {
  const codigo = sinComentarios(dialogo)

  it('las props nuevas son opcionales y apagadas por omisión', () => {
    assert.match(codigo, /permitirAgregar: \{ type: Boolean, default: false \}/)
    assert.match(codigo, /agregarCliente: \{ type: Function, default: null \}/)
  })

  it('no cambia sus emits (Recepción y Honorarios siguen igual)', () => {
    assert.match(codigo, /defineEmits\(\['update:modelValue', 'elegir', 'elegir-grupo'\]\)/)
  })

  it('el alta solo se ofrece con permitirAgregar, en la pestaña Clientes, con el texto del selector anterior', () => {
    assert.match(codigo, /v-if="propuestaAlta"/)
    assert.match(codigo, /nombreParaAgregar\(props\.clientes, termino\.value\)/)
    assert.match(codigo, /props\.permitirAgregar/)
    assert.ok(codigo.includes('Agregar «{{ propuestaAlta }}» como cliente nuevo'))
    assert.ok(
      codigo.includes('Úsalo si no aparece en la lista; administración lo completará después.'),
    )
  })

  it('al agregar bloquea el botón mientras crea y, si sale bien, elige el cliente y cierra', () => {
    assert.match(codigo, /:disable="agregando"/)
    assert.match(codigo, /await props\.agregarCliente\(propuestaAlta\.value\)/)
    assert.match(codigo, /if \(!cliente\) return/)
    assert.match(codigo, /elegir\(cliente\.id\)/)
  })

  it('ocultarRfc (apagada por omisión) quita la línea del RFC y deja de prometer la búsqueda por RFC', () => {
    assert.match(codigo, /ocultarRfc: \{ type: Boolean, default: false \}/)
    assert.match(codigo, /<div v-if="!ocultarRfc" class="text-caption text-grey-8">\s*RFC: /)
    assert.ok(
      codigo.includes('Busca por clave, razón social o RFC y haz clic en la tarjeta del cliente.'),
      'sin la prop, el subtítulo de siempre',
    )
    assert.ok(
      codigo.includes('Busca por clave o razón social y haz clic en la tarjeta del cliente.'),
    )
    assert.match(codigo, /props\.ocultarRfc/)
    assert.ok(codigo.includes('Ningún cliente coincide con esa clave o razón social.'))
  })

  it('SelectorClienteCartera activa ocultarRfc porque /clientes/elegibles no trae el RFC', () => {
    assert.match(plantillaDe(nuevo), /<SelectorClienteDialogo[^>]*\bocultar-rfc\b/)
  })

  it('ofrece un espacio «sin-resultados» con el mensaje de siempre como contenido por omisión', () => {
    assert.match(codigo, /<slot name="sin-resultados" :termino="termino">/)
    assert.ok(codigo.includes('Ningún cliente coincide con esa clave, razón social o RFC.'))
  })
})
