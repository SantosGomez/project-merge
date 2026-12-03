// Vista de consulta «Honorarios» (rebanada 66c): acceso, formatos, servicio, menú y ruta.
// Sin navegador y sin red: funciones puras, un servicio con api falsa y pruebas de texto sobre el router y el menú.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { CLAVES_SESION } from '../src/services/api.js'
import { crearAuthService } from '../src/services/authService.js'
import { crearHonorarioService } from '../src/services/honorarioService.js'
import {
  clienteDeFila,
  encargadoDeFila,
  etiquetaCobro,
  formatearMonto,
  formatearTiempo,
  mesActual,
  mesDePeriodo,
  mesSiguiente,
  mesAnterior,
  puedeVerHonorarios,
} from '../src/utils/honorarios.js'
import { opcionesSeguimiento } from '../src/utils/modulos.js'

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')

const sesion = (nivel, propios, extra = {}) => ({
  rol: 'contador',
  id: '5',
  honorariosPropios: propios,
  permisos: { seguimiento: { honorarios: nivel, calendario: 'edicion' } },
  ...extra,
})

describe('puedeVerHonorarios (regla de acceso)', () => {
  it('con nivel edicion entra aunque no sea encargado de ninguna fila', () => {
    assert.equal(puedeVerHonorarios(sesion('edicion', false)), true)
  })

  it('con nivel lectura entra solo si es encargado de al menos una fila', () => {
    assert.equal(puedeVerHonorarios(sesion('lectura', true)), true)
    assert.equal(puedeVerHonorarios(sesion('lectura', false)), false)
  })

  it('sin acceso o sin sesión no entra', () => {
    assert.equal(puedeVerHonorarios(sesion('sin_acceso', true)), false)
    assert.equal(puedeVerHonorarios(null), false)
    assert.equal(puedeVerHonorarios({}), false)
  })

  it('honorarios_propios debe ser exactamente true (un texto no cuenta)', () => {
    assert.equal(puedeVerHonorarios(sesion('lectura', 'true')), false)
  })
})

describe('formatos de la tabla', () => {
  it('los montos salen en pesos mexicanos a partir del texto de la API', () => {
    assert.equal(formatearMonto('80000.00'), '$80,000.00')
    assert.equal(formatearMonto('0.00'), '$0.00')
    assert.equal(formatearMonto('1234567.89'), '$1,234,567.89')
  })

  it('un monto ausente o roto se muestra como guion y no como NaN', () => {
    assert.equal(formatearMonto(null), '—')
    assert.equal(formatearMonto(undefined), '—')
    assert.equal(formatearMonto('abc'), '—')
  })

  it('el tiempo sale en horas y minutos', () => {
    assert.equal(formatearTiempo(450), '7 h 30 min')
    assert.equal(formatearTiempo(480), '8 h')
    assert.equal(formatearTiempo(45), '45 min')
    assert.equal(formatearTiempo(0), '0 min')
  })

  it('sin dato de tiempo se muestra un guion', () => {
    assert.equal(formatearTiempo(null), '—')
    assert.equal(formatearTiempo(undefined), '—')
  })

  it('el cobro dice la fecha en DD-MM-AAAA o «Por cobrar»', () => {
    assert.equal(etiquetaCobro('2026-06-12'), 'Cobrado el 12-06-2026')
    assert.equal(etiquetaCobro(null), 'Por cobrar')
    assert.equal(etiquetaCobro(''), 'Por cobrar')
  })

  it('el mes se muestra como «Junio 2026»', () => {
    assert.equal(mesDePeriodo('2026-06'), 'Junio 2026')
    assert.equal(mesDePeriodo('2027-01'), 'Enero 2027')
    assert.equal(mesDePeriodo('2026-12'), 'Diciembre 2026')
  })

  it('el mes actual sale de la fecha local, sin pasar por UTC', () => {
    assert.equal(mesActual(new Date(2026, 5, 30, 23, 59)), '2026-06')
    assert.equal(mesActual(new Date(2026, 0, 1, 0, 0)), '2026-01')
  })

  it('mes anterior y siguiente cruzan el año', () => {
    assert.equal(mesAnterior('2026-01'), '2025-12')
    assert.equal(mesAnterior('2026-06'), '2026-05')
    assert.equal(mesSiguiente('2026-12'), '2027-01')
    assert.equal(mesSiguiente('2026-06'), '2026-07')
  })

  it('el encargado que es la sesión se muestra como «Tú»', () => {
    const fila = { encargado_id: 5, encargado_nombre: 'Ana Pérez' }
    assert.equal(encargadoDeFila(fila, '5'), 'Tú')
    assert.equal(encargadoDeFila(fila, 5), 'Tú')
    assert.equal(encargadoDeFila(fila, '6'), 'Ana Pérez')
    assert.equal(encargadoDeFila(fila, null), 'Ana Pérez')
  })

  it('el cliente muestra clave y razón social, o solo la razón social si no hay clave', () => {
    assert.equal(
      clienteDeFila({ cliente_clave: 'MYFB', cliente_nombre: 'Mi Fábrica SA' }),
      'MYFB · Mi Fábrica SA',
    )
    assert.equal(
      clienteDeFila({ cliente_clave: null, cliente_nombre: 'Mi Fábrica SA' }),
      'Mi Fábrica SA',
    )
  })
})

describe('servicio de honorarios', () => {
  it('listar pide el mes y entrega filas y totales tal como llegan', async () => {
    const llamadas = []
    const api = {
      get: async (url, opciones) => {
        llamadas.push({ url, opciones })
        return {
          data: {
            periodo: '2026-06',
            honorarios: [{ id: 1 }],
            totales: { honorarios_total: '1.00' },
          },
        }
      },
    }
    const resultado = await crearHonorarioService({ api }).listar('2026-06')
    assert.deepEqual(llamadas, [
      { url: '/honorarios', opciones: { params: { periodo: '2026-06' } } },
    ])
    assert.deepEqual(resultado.honorarios, [{ id: 1 }])
    assert.equal(resultado.totales.honorarios_total, '1.00')
  })

  it('una respuesta sin la lista falla con el error de respuesta inesperada', async () => {
    const api = { get: async () => ({ data: { periodo: '2026-06' } }) }
    await assert.rejects(crearHonorarioService({ api }).listar('2026-06'), (error) => {
      assert.match(error.mensaje, /formato esperado/)
      return true
    })
  })
})

describe('sesión: honorarios_propios', () => {
  const almacen = () => {
    const datos = new Map()
    return {
      getItem: (c) => (datos.has(c) ? datos.get(c) : null),
      setItem: (c, v) => datos.set(c, String(v)),
      removeItem: (c) => datos.delete(c),
    }
  }

  it('el login guarda honorarios_propios y la sesión lo devuelve', async () => {
    const servicio = crearAuthService({
      almacen: almacen(),
      api: {
        post: async () => ({
          data: {
            rol: 'contador',
            id: 5,
            nombre: 'Ana',
            honorarios_propios: true,
            modulos: [],
            permisos: {},
          },
        }),
      },
    })
    const entrada = await servicio.login('a@b.mx', 'x')
    assert.equal(entrada.honorariosPropios, true)
    assert.equal(servicio.getHonorariosPropios(), true)
  })

  it('sin la marca queda en false y limpiar la sesión la borra', async () => {
    const servicio = crearAuthService({
      almacen: almacen(),
      api: { post: async () => ({ data: { rol: 'contador', id: 5, nombre: 'Ana' } }) },
    })
    await servicio.login('a@b.mx', 'x')
    assert.equal(servicio.getHonorariosPropios(), false)
    servicio.setHonorariosPropios(true)
    assert.equal(servicio.getHonorariosPropios(), true)
    servicio.limpiarSesion()
    assert.equal(servicio.getHonorariosPropios(), false)
  })

  it('la clave de sesión existe y el store la expone y la refresca desde el perfil', () => {
    assert.equal(typeof CLAVES_SESION.honorariosPropios, 'string')
    const store = leer('../src/stores/session.js')
    assert.match(store, /honorariosPropios: authService\.getHonorariosPropios/)
    assert.match(store, /perfil\?\.honorarios_propios === true/)
  })
})

describe('menú y ruta de «Honorarios»', () => {
  const permisosDe = (nivel) => ({ seguimiento: { honorarios: nivel } })

  it('opcionesSeguimiento la ofrece al administrador y al contador encargado, y no al contador sin filas', () => {
    const rutas = (s) => opcionesSeguimiento(s).map((o) => o.ruta)
    assert.ok(
      rutas({
        rol: 'administrador',
        honorariosPropios: false,
        permisos: permisosDe('edicion'),
      }).includes('honorarios'),
    )
    assert.ok(
      rutas({ rol: 'contador', honorariosPropios: true, permisos: permisosDe('lectura') }).includes(
        'honorarios',
      ),
    )
    assert.ok(
      !rutas({
        rol: 'contador',
        honorariosPropios: false,
        permisos: permisosDe('lectura'),
      }).includes('honorarios'),
    )
    assert.ok(
      !rutas({
        rol: 'auxiliar',
        honorariosPropios: false,
        permisos: permisosDe('sin_acceso'),
      }).includes('honorarios'),
    )
  })

  it('la opción lleva el nombre, el icono y el texto de ayuda acordados', () => {
    const opcion = opcionesSeguimiento({
      rol: 'administrador',
      permisos: permisosDe('edicion'),
    }).find((o) => o.ruta === 'honorarios')
    assert.equal(opcion.nombre, 'Honorarios')
    assert.equal(opcion.path, '/honorarios')
    assert.equal(opcion.icono, 'payments')
    assert.equal(opcion.descripcion, 'Honorarios por mes y su reparto')
  })

  it('la ruta /honorarios declara la sección «honorarios» de Seguimiento', () => {
    const router = leer('../src/router/index.js')
    const bloque = router.slice(router.indexOf("name: 'honorarios'"))
    assert.match(bloque.slice(0, 400), /path: 'honorarios'|seccion: 'honorarios'/)
    assert.match(bloque.slice(0, 400), /seccion: 'honorarios'/)
    assert.match(bloque.slice(0, 400), /modulo: MODULOS\.seguimiento/)
  })

  it('la guardia de la ruta usa puedeVerHonorarios (lectura sin filas propias = acceso denegado)', () => {
    const router = leer('../src/router/index.js')
    assert.match(router, /to\.meta\.seccion === 'honorarios' && !puedeVerHonorarios\(sesion\)/)
  })

  it('el menú lateral del celular y el dock tienen la opción, el dock con tooltip y aria-label', () => {
    const layout = leer('../src/layouts/MaquetaLayout.vue')
    const lateral = layout.slice(0, layout.indexOf('<script'))
    // Una por cada rol que la puede ver en el menú lateral: administrador, contador y administrativo.
    assert.equal((lateral.match(/name: 'honorarios'/g) ?? []).length, 3)
    assert.match(lateral, /aria-label="Ir a Honorarios"/)
    assert.match(lateral, /<q-icon name="payments" \/>/)
    // El menú lateral no lleva tooltip en sus ítems.
    const bloqueLateral = lateral.slice(
      lateral.indexOf("name: 'honorarios'") - 400,
      lateral.indexOf("name: 'honorarios'") + 600,
    )
    assert.doesNotMatch(bloqueLateral, /q-tooltip/)
    // El dock: la opción con el texto acordado y el rol que la ve.
    assert.match(
      layout,
      /opcion\(\s*'honorarios',\s*'Honorarios',\s*'Honorarios por mes y su reparto',\s*'payments',\s*'honorarios',\s*'Ir a Honorarios',?\s*\)/,
    )
    // Y entra a la lista del administrador, del contador y del administrativo.
    assert.equal((layout.match(/calendario,\s*honorarios/g) ?? []).length, 3)
  })

  it('«Honorarios» se oculta del menú si la sesión no puede verla', () => {
    const layout = leer('../src/layouts/MaquetaLayout.vue')
    assert.match(layout, /puedeVerHonorarios\(session\)/)
  })
})

describe('página «Honorarios»', () => {
  const pagina = leer('../src/pages/HonorariosPage.vue')
  // Desde la 66f la tabla y las tarjetas de cada mes viven en HonorariosMes.vue.
  const mes = leer('../src/components/HonorariosMes.vue')

  it('muestra los estados de cargando, vacío y error con reintento', () => {
    assert.match(pagina, /Cargando honorarios/)
    assert.match(pagina, /No hay honorarios registrados en/)
    assert.match(pagina, /<ErrorState/)
    assert.match(pagina, /@retry="cargar"/)
  })

  it('la tabla de cada mes tiene las dos etiquetas de vacío y no pagina', () => {
    assert.match(mes, /no-data-label="Sin honorarios"/)
    assert.match(mes, /no-results-label="Sin honorarios"/)
    assert.match(mes, /hide-pagination/)
  })

  it('las columnas son las acordadas', () => {
    for (const titulo of [
      'Encargado',
      'Cliente y concepto',
      'Honorarios',
      'Part. encargado',
      'Part. equipo',
      'Part. Alex',
      'Tiempo',
      'Cobro',
    ]) {
      assert.ok(mes.includes(`'${titulo}'`), titulo)
    }
  })

  it('el selector de año (66f, en lugar del de mes) tiene flechas con tooltip y aria-label', () => {
    assert.match(pagina, /aria-label="Año anterior"/)
    assert.match(pagina, /aria-label="Año siguiente"/)
    assert.match(pagina, /<q-tooltip :delay="500">Muestra los honorarios del año anterior\./)
    assert.match(pagina, /transition-show="jump-down"/)
    assert.match(pagina, /:transition-duration="180"/)
  })

  it('no usa new Date con fechas de texto ni colores sueltos', () => {
    assert.doesNotMatch(pagina, /new Date\(['"`]/)
    assert.doesNotMatch(pagina, /#[0-9a-fA-F]{3,8}\b/)
  })
})
