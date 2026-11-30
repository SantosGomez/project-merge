// Pruebas de los cálculos puros del lienzo de firma (lienzoFirma.js).
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import {
  medidasDelLienzo,
  posicionEnLienzo,
  crearLienzoFirma,
  tintaDePaleta,
} from './lienzoFirma.js'

test('medidasDelLienzo multiplica el tamaño CSS por la densidad de píxeles y redondea', () => {
  assert.deepEqual(medidasDelLienzo({ anchoCss: 293, altoCss: 120, dpr: 2 }), {
    ancho: 586,
    alto: 240,
    escala: 2,
  })
  assert.deepEqual(medidasDelLienzo({ anchoCss: 293.4, altoCss: 120, dpr: 1.5 }), {
    ancho: 440,
    alto: 180,
    escala: 1.5,
  })
})

test('medidasDelLienzo toma dpr inválido o ausente como 1', () => {
  const esperado = { ancho: 293, alto: 120, escala: 1 }
  for (const dpr of [undefined, 0, -2, NaN, 'dos', Infinity]) {
    assert.deepEqual(medidasDelLienzo({ anchoCss: 293, altoCss: 120, dpr }), esperado)
  }
})

test('posicionEnLienzo devuelve coordenadas CSS relativas al lienzo', () => {
  const rect = { left: 40, top: 300 }
  assert.deepEqual(posicionEnLienzo(rect, { clientX: 100, clientY: 350 }), { x: 60, y: 50 })
})

// Rebanada 61: el lienzo de firma pasa a ser uno solo para Recepción y Direccionamiento.
describe('crearLienzoFirma', () => {
  const crearDobles = ({ ancho = 300, alto = 120, dpr = 2, alDibujar = null } = {}) => {
    const operaciones = []
    const ctx = {
      lineWidth: 0,
      lineCap: '',
      lineJoin: '',
      strokeStyle: '',
      fillStyle: '',
      setTransform: (...a) => operaciones.push(['setTransform', ...a]),
      clearRect: (...a) => operaciones.push(['clearRect', ...a]),
      beginPath: () => operaciones.push(['beginPath']),
      arc: (...a) => operaciones.push(['arc', ...a]),
      fill: () => operaciones.push(['fill']),
      moveTo: (...a) => operaciones.push(['moveTo', ...a]),
      lineTo: (...a) => operaciones.push(['lineTo', ...a]),
      stroke: () => operaciones.push(['stroke']),
    }
    const elemento = {
      width: 0,
      height: 0,
      clientWidth: ancho,
      clientHeight: alto,
      capturado: null,
      getContext: () => ctx,
      getBoundingClientRect: () => ({ left: 10, top: 20 }),
      setPointerCapture(id) {
        this.capturado = id
      },
    }
    const instancias = []
    class Observador {
      constructor(cb) {
        this.cb = cb
        this.desconectado = false
        instancias.push(this)
      }
      observe() {}
      disconnect() {
        this.desconectado = true
      }
    }
    const vacia = { value: true }
    const lienzo = crearLienzoFirma({
      canvas: { value: elemento },
      vacia,
      alDibujar,
      tinta: () => 'navy',
      Observador,
      leerDpr: () => dpr,
    })
    return { lienzo, elemento, ctx, operaciones, instancias, vacia }
  }

  test('mide con la densidad del dispositivo y configura el trazo', () => {
    const { lienzo, elemento, ctx, operaciones } = crearDobles({ ancho: 300, alto: 120, dpr: 2 })
    lienzo.iniciar()
    assert.equal(elemento.width, 600)
    assert.equal(elemento.height, 240)
    assert.deepEqual(operaciones[0], ['setTransform', 2, 0, 0, 2, 0, 0])
    assert.equal(ctx.lineWidth, 2)
    assert.equal(ctx.lineCap, 'round')
    assert.equal(ctx.strokeStyle, 'navy')
  })

  test('se vuelve a medir cuando cambia el tamaño y repinta los trazos', () => {
    const { lienzo, elemento, operaciones, instancias } = crearDobles()
    lienzo.iniciar()
    lienzo.empezar({ pointerType: 'mouse', button: 0, pointerId: 1, clientX: 20, clientY: 30 })
    lienzo.dibujar({ clientX: 40, clientY: 50 })
    elemento.clientWidth = 400
    operaciones.length = 0
    instancias[0].cb()
    assert.deepEqual(operaciones[0], ['setTransform', 2, 0, 0, 2, 0, 0])
    assert.equal(elemento.width, 800)
    assert.ok(
      operaciones.some(([op]) => op === 'stroke'),
      'repinta el trazo guardado',
    )
  })

  test('sin canvas no se inicializa ni falla', () => {
    const lienzo = crearLienzoFirma({ canvas: { value: null }, vacia: { value: true } })
    assert.equal(lienzo.iniciar(), null)
  })

  test('un toque sin movimiento deja un punto y marca la firma como dibujada', () => {
    const alDibujar = []
    const { lienzo, elemento, operaciones, vacia } = crearDobles({
      dpr: 2,
      alDibujar: () => alDibujar.push(true),
    })
    lienzo.iniciar()
    operaciones.length = 0
    lienzo.empezar({
      pointerType: 'touch',
      isPrimary: true,
      pointerId: 7,
      clientX: 110,
      clientY: 40,
    })
    assert.equal(vacia.value, false)
    assert.equal(alDibujar.length, 1)
    assert.equal(elemento.capturado, 7)
    const punto = operaciones.find(([op]) => op === 'arc')
    assert.deepEqual(punto, ['arc', 100, 20, 1, 0, Math.PI * 2])
  })

  test('ignora el segundo dedo y el botón derecho del ratón', () => {
    const { lienzo, vacia } = crearDobles()
    lienzo.iniciar()
    lienzo.empezar({ pointerType: 'touch', isPrimary: false, pointerId: 2, clientX: 0, clientY: 0 })
    assert.equal(vacia.value, true)
    lienzo.empezar({ pointerType: 'mouse', button: 2, pointerId: 3, clientX: 0, clientY: 0 })
    assert.equal(vacia.value, true)
  })

  test('dibujar continúa el trazo y terminar lo cierra', () => {
    const { lienzo, operaciones } = crearDobles()
    lienzo.iniciar()
    lienzo.empezar({ pointerType: 'mouse', button: 0, pointerId: 1, clientX: 20, clientY: 30 })
    operaciones.length = 0
    lienzo.dibujar({ clientX: 30, clientY: 40 })
    assert.ok(operaciones.some(([op]) => op === 'stroke'))
    lienzo.dibujar({ clientX: 50, clientY: 60 })
    const antes = operaciones.length
    lienzo.terminar()
    lienzo.dibujar({ clientX: 70, clientY: 80 })
    assert.equal(operaciones.length, antes, 'después de terminar ya no dibuja')
  })

  test('el movimiento y la liberación de otro dedo no dibujan ni cortan el trazo en curso', () => {
    const { lienzo, operaciones } = crearDobles()
    lienzo.iniciar()
    lienzo.empezar({
      pointerType: 'touch',
      isPrimary: true,
      pointerId: 1,
      clientX: 20,
      clientY: 30,
    })
    lienzo.dibujar({ pointerId: 1, clientX: 30, clientY: 40 })
    const antes = operaciones.length
    lienzo.dibujar({ pointerId: 2, clientX: 200, clientY: 200 })
    lienzo.terminar({ pointerId: 2 })
    assert.equal(operaciones.length, antes, 'el segundo dedo no dibuja')
    lienzo.dibujar({ pointerId: 1, clientX: 50, clientY: 60 })
    assert.ok(operaciones.length > antes, 'el trazo del dedo principal sigue activo')
    lienzo.terminar({ pointerId: 1 })
    const despues = operaciones.length
    lienzo.dibujar({ pointerId: 1, clientX: 70, clientY: 80 })
    assert.equal(operaciones.length, despues, 'al soltar el dedo principal termina')
  })

  test('limpiar borra el trazo y vuelve a marcar la firma como vacía', () => {
    const { lienzo, operaciones, vacia } = crearDobles()
    lienzo.iniciar()
    lienzo.empezar({ pointerType: 'mouse', button: 0, pointerId: 1, clientX: 20, clientY: 30 })
    assert.equal(vacia.value, false)
    operaciones.length = 0
    lienzo.limpiar()
    assert.equal(vacia.value, true)
    assert.ok(operaciones.some(([op]) => op === 'clearRect'))
    const antes = operaciones.length
    lienzo.dibujar({ clientX: 70, clientY: 80 })
    assert.equal(operaciones.length, antes, 'tras limpiar no queda trazo en curso')
  })
})

describe('tintaDePaleta', () => {
  const estilo = (valores) => ({ getPropertyValue: (clave) => valores[clave] ?? '' })

  test('usa el color primario de Quasar y cae en el texto de la paleta', () => {
    assert.equal(tintaDePaleta(estilo({ '--q-primary': ' #123456 ' })), '#123456')
    assert.equal(tintaDePaleta(estilo({ '--dg-texto': ' #654321 ' })), '#654321')
    assert.equal(tintaDePaleta(estilo({})), '')
  })
})
