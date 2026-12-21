import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { crearRhService } from '../src/services/rhService.js'
import {
  AVISO_DATOS_DE_SALUD,
  OPCIONES_TIPO_INCAPACIDAD,
  aniosParaFiltro,
  contarDiasNaturales,
  etiquetaTipoIncapacidad,
  formularioDeIncapacidad,
  formularioIncapacidadVacio,
  hayDatosSinGuardarIncapacidad,
  resumenDeDiasEnVivo,
  textoDias,
  validarFormularioIncapacidad,
} from '../src/modulos/rh/logica/incapacidades.js'

/** Rebanada 142: lógica de incapacidades, servicio y estructura de la pantalla. */
const requerir = createRequire(import.meta.url)
const ruta = (r) => fileURLToPath(new URL(r, import.meta.url))
const leer = (r) => readFileSync(ruta(r), 'utf8')
const HOY = new Date(2026, 11, 21)
const valido = (cambio = {}) => ({
  usuario_id: 7,
  tipo: 'enfermedad_general',
  fecha_inicio: '10-12-2026',
  fecha_fin: '14-12-2026',
  folio: '',
  observaciones: '',
  ...cambio,
})

describe('142: días naturales y textos', () => {
  it('cuenta inicio y fin, fines de semana incluidos', () => {
    assert.equal(contarDiasNaturales('2026-12-10', '2026-12-10'), 1)
    assert.equal(contarDiasNaturales('2026-12-10', '2026-12-14'), 5)
    assert.equal(contarDiasNaturales('2026-12-30', '2027-01-02'), 4)
    assert.equal(contarDiasNaturales('2028-02-28', '2028-03-01'), 3)
  })

  it('coincide con el del backend en muchos rangos', () => {
    const backend = requerir('../../Backend/src/utils/rhIncapacidades.js')
    const iso = (f) =>
      `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`
    for (let desde = 0; desde < 400; desde += 17) {
      for (const largo of [0, 1, 6, 30, 200]) {
        const a = new Date(2026, 0, 1 + desde)
        const b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + largo)
        assert.equal(
          contarDiasNaturales(iso(a), iso(b)),
          backend.contarDiasNaturales(iso(a), iso(b)),
        )
      }
    }
  })

  it('«1 día» y «N días»; etiquetas de tipo visibles', () => {
    assert.equal(textoDias(1), '1 día')
    assert.equal(textoDias(5), '5 días')
    assert.equal(etiquetaTipoIncapacidad('enfermedad_general'), 'Enfermedad general')
    assert.equal(etiquetaTipoIncapacidad('riesgo_trabajo'), 'Riesgo de trabajo')
    assert.equal(etiquetaTipoIncapacidad('maternidad'), 'Maternidad')
    assert.deepEqual(
      OPCIONES_TIPO_INCAPACIDAD.map((o) => o.value),
      ['enfermedad_general', 'riesgo_trabajo', 'maternidad'],
    )
    assert.equal(
      AVISO_DATOS_DE_SALUD,
      'Las incapacidades son datos de salud: solo las ve el personal de RH.',
    )
  })

  it('el resumen en vivo dice cuántos días son mientras las fechas son válidas', () => {
    assert.equal(
      resumenDeDiasEnVivo({ fecha_inicio: '10-12-2026', fecha_fin: '14-12-2026' }),
      'Son 5 días.',
    )
    assert.equal(
      resumenDeDiasEnVivo({ fecha_inicio: '10-12-2026', fecha_fin: '10-12-2026' }),
      'Es 1 día.',
    )
    assert.equal(resumenDeDiasEnVivo({ fecha_inicio: '10-12-2026', fecha_fin: '' }), '')
    assert.equal(resumenDeDiasEnVivo({ fecha_inicio: '14-12-2026', fecha_fin: '10-12-2026' }), '')
  })

  it('los años del filtro van del siguiente a tres atrás', () => {
    assert.deepEqual(aniosParaFiltro(HOY), [2027, 2026, 2025, 2024, 2023])
  })
})

describe('142: formulario', () => {
  it('formulario en blanco y desde una incapacidad (fechas DD-MM-AAAA)', () => {
    assert.deepEqual(formularioIncapacidadVacio(), {
      usuario_id: null,
      tipo: '',
      fecha_inicio: '',
      fecha_fin: '',
      folio: '',
      observaciones: '',
    })
    const f = formularioDeIncapacidad({
      id: 3,
      usuario_id: 7,
      tipo: 'maternidad',
      fecha_inicio: '2026-12-10',
      fecha_fin: '2026-12-14',
      folio: null,
      observaciones: null,
    })
    assert.deepEqual(f, {
      usuario_id: 7,
      tipo: 'maternidad',
      fecha_inicio: '10-12-2026',
      fecha_fin: '14-12-2026',
      folio: '',
      observaciones: '',
    })
  })

  it('hayDatosSinGuardar compara contra el formulario original', () => {
    assert.equal(
      hayDatosSinGuardarIncapacidad(formularioIncapacidadVacio(), formularioIncapacidadVacio()),
      false,
    )
    assert.equal(
      hayDatosSinGuardarIncapacidad(
        { ...formularioIncapacidadVacio(), folio: '  ' },
        formularioIncapacidadVacio(),
      ),
      false,
    )
    assert.equal(
      hayDatosSinGuardarIncapacidad(
        { ...formularioIncapacidadVacio(), tipo: 'maternidad' },
        formularioIncapacidadVacio(),
      ),
      true,
    )
    const original = valido()
    assert.equal(hayDatosSinGuardarIncapacidad({ ...original }, original), false)
    assert.equal(
      hayDatosSinGuardarIncapacidad({ ...original, fecha_fin: '15-12-2026' }, original),
      true,
    )
  })

  it('arma el cuerpo de la API con AAAA-MM-DD y nulls en lo opcional', () => {
    const r = validarFormularioIncapacidad(
      valido({ folio: ' AB-1 ', observaciones: ' reposo ' }),
      { esAlta: true },
      HOY,
    )
    assert.equal(r.valido, true)
    assert.deepEqual(r.cuerpo, {
      usuario_id: 7,
      tipo: 'enfermedad_general',
      fecha_inicio: '2026-12-10',
      fecha_fin: '2026-12-14',
      folio: 'AB-1',
      observaciones: 'reposo',
    })
    const sinOpcionales = validarFormularioIncapacidad(valido(), { esAlta: true }, HOY)
    assert.equal(sinOpcionales.cuerpo.folio, null)
    assert.equal(sinOpcionales.cuerpo.observaciones, null)
  })

  it('en edición no manda la persona', () => {
    const r = validarFormularioIncapacidad(valido(), { esAlta: false }, HOY)
    assert.equal(r.valido, true)
    assert.equal('usuario_id' in r.cuerpo, false)
  })

  it('pide persona (solo al crear), tipo y fechas reales', () => {
    const alta = validarFormularioIncapacidad(valido({ usuario_id: null }), { esAlta: true }, HOY)
    assert.ok(alta.errores.usuario_id)
    assert.equal(
      validarFormularioIncapacidad(valido({ usuario_id: null }), { esAlta: false }, HOY).valido,
      true,
    )
    assert.ok(
      validarFormularioIncapacidad(valido({ tipo: '' }), { esAlta: true }, HOY).errores.tipo,
    )
    assert.ok(
      validarFormularioIncapacidad(valido({ fecha_inicio: '31-02-2026' }), { esAlta: true }, HOY)
        .errores.fecha_inicio,
    )
    assert.ok(
      validarFormularioIncapacidad(valido({ fecha_fin: '' }), { esAlta: true }, HOY).errores
        .fecha_fin,
    )
    assert.ok(
      validarFormularioIncapacidad(valido({ fecha_fin: '09-12-2026' }), { esAlta: true }, HOY)
        .errores.fecha_fin,
    )
  })

  it('rango: máximo 365 días y a no más de un año de hoy', () => {
    const largo = validarFormularioIncapacidad(
      valido({ fecha_inicio: '01-06-2026', fecha_fin: '01-06-2027' }),
      { esAlta: true },
      HOY,
    )
    assert.ok(largo.errores.fecha_fin)
    const justo = validarFormularioIncapacidad(
      valido({ fecha_inicio: '01-06-2026', fecha_fin: '31-05-2027' }),
      { esAlta: true },
      HOY,
    )
    assert.equal(justo.valido, true)
    assert.ok(
      validarFormularioIncapacidad(
        valido({ fecha_inicio: '20-12-2025', fecha_fin: '22-12-2025' }),
        { esAlta: true },
        HOY,
      ).errores.fecha_inicio,
    )
    assert.equal(
      validarFormularioIncapacidad(
        valido({ fecha_inicio: '21-12-2025', fecha_fin: '22-12-2025' }),
        { esAlta: true },
        HOY,
      ).valido,
      true,
    )
    assert.ok(
      validarFormularioIncapacidad(
        valido({ fecha_inicio: '21-12-2027', fecha_fin: '22-12-2027' }),
        { esAlta: true },
        HOY,
      ).errores.fecha_fin,
    )
  })

  it('folio: letras, números y guiones, hasta 30; observaciones hasta 500', () => {
    assert.ok(
      validarFormularioIncapacidad(valido({ folio: 'AB 12' }), { esAlta: true }, HOY).errores.folio,
    )
    assert.ok(
      validarFormularioIncapacidad(valido({ folio: 'A'.repeat(31) }), { esAlta: true }, HOY).errores
        .folio,
    )
    assert.equal(
      validarFormularioIncapacidad(valido({ folio: 'A'.repeat(30) }), { esAlta: true }, HOY).valido,
      true,
    )
    assert.ok(
      validarFormularioIncapacidad(
        valido({ observaciones: 'a'.repeat(501) }),
        { esAlta: true },
        HOY,
      ).errores.observaciones,
    )
  })
})

describe('142: servicio', () => {
  const falsa = () => {
    const llamadas = []
    const api = {
      get: async (url, opciones) => {
        llamadas.push(['get', url, opciones])
        if (url === '/rh/incapacidades/personas')
          return { data: { personas: [{ id: 1, nombre: 'Ana' }] } }
        return { data: { incapacidades: [{ id: 1 }] } }
      },
      post: async (url, cuerpo) => {
        llamadas.push(['post', url, cuerpo])
        return { data: { incapacidad: { id: 9 } } }
      },
      patch: async (url, cuerpo) => {
        llamadas.push(['patch', url, cuerpo])
        return { data: { incapacidad: { id: 9 } } }
      },
    }
    return { api, llamadas }
  }

  it('lista con filtros solo cuando existen', async () => {
    const { api, llamadas } = falsa()
    const s = crearRhService({ api })
    assert.deepEqual(await s.listarIncapacidades({}), [{ id: 1 }])
    await s.listarIncapacidades({ usuarioId: 4, anio: 2026 })
    assert.deepEqual(llamadas[0][2], { params: {} })
    assert.deepEqual(llamadas[1][2], { params: { usuario_id: 4, anio: 2026 } })
  })

  it('personas, alta y edición', async () => {
    const { api, llamadas } = falsa()
    const s = crearRhService({ api })
    assert.deepEqual(await s.listarPersonasIncapacidades(), [{ id: 1, nombre: 'Ana' }])
    assert.deepEqual(await s.crearIncapacidad({ tipo: 'maternidad' }), { id: 9 })
    assert.deepEqual(await s.editarIncapacidad(5, { tipo: 'maternidad' }), { id: 9 })
    assert.deepEqual(llamadas[1].slice(0, 2), ['post', '/rh/incapacidades'])
    assert.deepEqual(llamadas[2].slice(0, 2), ['patch', '/rh/incapacidades/5'])
  })

  it('una respuesta con otra forma da error en lugar de datos raros', async () => {
    const s = crearRhService({
      api: { get: async () => ({ data: {} }), post: async () => ({ data: {} }) },
    })
    await assert.rejects(() => s.listarIncapacidades({}))
    await assert.rejects(() => s.listarPersonasIncapacidades())
    await assert.rejects(() => s.crearIncapacidad({}))
  })
})

describe('142: pantalla y diálogo', () => {
  const pagina = leer('../src/modulos/rh/pages/IncapacidadesPage.vue')
  const dialogo = existsSync(ruta('../src/modulos/rh/components/IncapacidadDialog.vue'))
    ? leer('../src/modulos/rh/components/IncapacidadDialog.vue')
    : ''

  it('Incapacidades ya no es «pronto»; Calendario sigue igual', () => {
    assert.doesNotMatch(pagina, /SeccionPronto/)
    assert.match(leer('../src/modulos/rh/pages/CalendarioAusenciasPage.vue'), /<SeccionPronto/)
  })

  it('la página usa tabla con textos de vacío, filtros, aviso de salud y recarga en silencio', () => {
    assert.match(pagina, /<q-table/)
    assert.match(pagina, /no-data-label=/)
    assert.match(pagina, /no-results-label=/)
    assert.match(pagina, /AVISO_DATOS_DE_SALUD/)
    assert.match(pagina, /Registrar incapacidad/)
    assert.match(pagina, /nivelEn\(session, 'rh', 'incapacidades'\) === 'edicion'/)
    assert.match(pagina, /visibilitychange/)
    assert.match(pagina, /<q-select/)
    assert.match(pagina, /use-input/)
    assert.match(pagina, /<IncapacidadDialog/)
    assert.doesNotMatch(pagina, /#[0-9a-fA-F]{3,8}\b/, 'colores solo desde la paleta')
    assert.match(pagina, /scrollWidth|@media \(max-width: 599px\)/)
  })

  it('el botón de editar es solo icono con tooltip y aria-label; el de registrar tiene etiqueta sin tooltip', () => {
    assert.match(pagina, /icon="edit"[\s\S]{0,300}:aria-label="`Editar la incapacidad de/)
    assert.match(pagina, /<q-tooltip>Editar incapacidad<\/q-tooltip>/)
    assert.doesNotMatch(pagina, /label="Registrar incapacidad"[^>]*>\s*<q-tooltip/)
  })

  it('el diálogo sigue el patrón de formularios del proyecto', () => {
    assert.ok(dialogo, 'existe IncapacidadDialog.vue')
    assert.match(dialogo, /:persistent="guardando \|\| hayCambios"/)
    assert.match(dialogo, /@shake="pedirDescartar"/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.match(dialogo, /transition-show="dialogo-entra"/)
    assert.match(dialogo, /:transition-duration="220"/)
    assert.match(dialogo, /boton-presionable/)
    assert.match(dialogo, /enfocarPrimerError/)
    assert.match(dialogo, /aria-hidden="true" class="required-mark"/)
    assert.match(dialogo, /label for=/)
    assert.match(dialogo, /resumenDeDiasEnVivo/)
    assert.match(dialogo, /if \(guardando\.value\) return/)
    assert.match(dialogo, /v-if="esAlta"/)
    assert.doesNotMatch(dialogo, /#[0-9a-fA-F]{3,8}\b/, 'colores solo desde la paleta')
  })
})
