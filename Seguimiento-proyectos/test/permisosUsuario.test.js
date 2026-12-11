// Rebanada 65b: el directorio de Usuarios muestra módulos y permisos, y el diálogo «Permisos» los edita.
// Lógica pura (formulario, restablecer, cuerpo del PUT, chips y filtro), servicio con api falsa y
// comprobaciones de texto sobre las pantallas.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { crearAjustesService } from '../src/services/ajustesService.js'
import { CATALOGO, NIVELES, nivelPorOmision, seccionesDe } from '../src/utils/permisosCatalogo.js'
import {
  cambiarAccesoDocumentos,
  cambiarAccesoSat,
  cambiarRolDocumentos,
  chipsDeModulos,
  cuerpoParaGuardar,
  filtrarPorModulo,
  formularioDesdeDetalle,
  hayCambiosDePermisos,
  nombreDeSeccion,
  restablecerSegunRol,
} from '../src/utils/permisosUsuario.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8').replace(/\r\n/g, '\n')
const requerir = createRequire(import.meta.url)

const seccion = (nombre, nivel, nivelDelRol = nivel) => ({
  seccion: nombre,
  nivel,
  nivelDelRol,
  personalizado: nivel !== nivelDelRol,
})

/** Detalle como lo entrega GET /ajustes/usuarios/:id/permisos: contador con Documentos de practicante. */
const detalle = () => ({
  modulos: [
    {
      modulo: 'seguimiento',
      rol: 'contador',
      tieneAcceso: true,
      secciones: [
        seccion('resumen_equipo', 'sin_acceso'),
        seccion('mi_resumen', 'edicion'),
        seccion('mi_trabajo', 'lectura', 'edicion'),
        seccion('auditorias', 'edicion'),
        seccion('calendario', 'edicion'),
        seccion('directorio', 'sin_acceso'),
      ],
    },
    {
      modulo: 'documentos',
      rol: 'practicante',
      tieneAcceso: true,
      secciones: [
        seccion('recepcion', 'sin_acceso'),
        seccion('direccionamiento', 'sin_acceso'),
        seccion('dashboard', 'lectura'),
        seccion('clientes', 'lectura'),
        seccion('seguimiento', 'lectura'),
      ],
    },
  ],
})

const nivelDe = (form, modulo, nombre) =>
  form.modulos.find((m) => m.modulo === modulo).secciones.find((s) => s.seccion === nombre).nivel

describe('65b: copia del catálogo de permisos en el frontend', () => {
  it('es idéntica a la del backend (módulos, roles, secciones y niveles por omisión)', () => {
    const backend = requerir('../../Backend/src/config/permisos.js')
    assert.deepEqual(NIVELES, backend.NIVELES)
    assert.deepEqual(CATALOGO, backend.CATALOGO)
    for (const modulo of Object.keys(CATALOGO)) {
      assert.deepEqual(seccionesDe(modulo), backend.seccionesDe(modulo))
      for (const rol of [...CATALOGO[modulo].roles, null, 'inexistente']) {
        for (const nombre of seccionesDe(modulo)) {
          assert.equal(
            nivelPorOmision(modulo, rol, nombre),
            backend.nivelPorOmision(modulo, rol, nombre),
            `${modulo}/${rol}/${nombre}`,
          )
        }
      }
    }
  })

  it('todas las secciones tienen nombre legible en español', () => {
    for (const modulo of Object.keys(CATALOGO)) {
      for (const nombre of seccionesDe(modulo)) {
        const legible = nombreDeSeccion(modulo, nombre)
        assert.ok(legible && legible !== nombre, `${modulo}/${nombre}`)
      }
    }
  })
})

describe('65b: formulario del diálogo «Permisos»', () => {
  it('sin tocar nada no hay cambios ni cuerpo que guardar', () => {
    const original = formularioDesdeDetalle(detalle())
    const form = formularioDesdeDetalle(detalle())
    assert.equal(hayCambiosDePermisos(original, form), false)
    assert.deepEqual(cuerpoParaGuardar(original, form), { modulos: [] })
  })

  it('cambiar el nivel de una sección solo manda esa sección', () => {
    const original = formularioDesdeDetalle(detalle())
    const form = formularioDesdeDetalle(detalle())
    form.modulos[1].secciones.find((s) => s.seccion === 'recepcion').nivel = 'edicion'
    assert.equal(hayCambiosDePermisos(original, form), true)
    assert.deepEqual(cuerpoParaGuardar(original, form), {
      modulos: [{ modulo: 'documentos', secciones: [{ seccion: 'recepcion', nivel: 'edicion' }] }],
    })
  })

  it('«Restablecer según el rol» pone cada sección en el nivel del rol y se guarda con Guardar', () => {
    const original = formularioDesdeDetalle(detalle())
    const form = formularioDesdeDetalle(detalle())
    restablecerSegunRol(form)
    assert.equal(nivelDe(form, 'seguimiento', 'mi_trabajo'), 'edicion')
    assert.deepEqual(cuerpoParaGuardar(original, form), {
      modulos: [
        { modulo: 'seguimiento', secciones: [{ seccion: 'mi_trabajo', nivel: 'edicion' }] },
      ],
    })
  })

  it('cambiar el rol de Documentos recalcula «según su rol» y manda todas las secciones del módulo', () => {
    const original = formularioDesdeDetalle(detalle())
    const form = formularioDesdeDetalle(detalle())
    cambiarRolDocumentos(form, 'recepcionista')
    const recepcion = form.modulos[1].secciones.find((s) => s.seccion === 'recepcion')
    assert.equal(recepcion.nivelDelRol, 'edicion')
    assert.equal(
      recepcion.nivel,
      'edicion',
      'una sección que seguía al rol toma el nivel del rol nuevo',
    )
    const cuerpo = cuerpoParaGuardar(original, form)
    assert.equal(cuerpo.modulos.length, 1)
    assert.equal(cuerpo.modulos[0].modulo, 'documentos')
    assert.equal(cuerpo.modulos[0].rol, 'recepcionista')
    assert.equal(cuerpo.modulos[0].secciones.length, 5)
  })

  it('cambiar el rol conserva solo las excepciones: la sección personalizada mantiene su nivel', () => {
    const base = detalle()
    base.modulos[1].secciones[0] = seccion('recepcion', 'lectura', 'sin_acceso')
    const form = formularioDesdeDetalle(base)
    cambiarRolDocumentos(form, 'contador')
    const recepcion = form.modulos[1].secciones.find((s) => s.seccion === 'recepcion')
    assert.equal(recepcion.nivel, 'lectura')
    assert.equal(recepcion.nivelDelRol, 'sin_acceso')
    assert.equal(nivelDe(form, 'documentos', 'dashboard'), 'edicion')
  })

  it('dar acceso a Documentos y elegir Contador no deja ninguna excepción en el cuerpo del PUT', () => {
    const sinAcceso = detalle()
    sinAcceso.modulos[1] = {
      modulo: 'documentos',
      rol: null,
      tieneAcceso: false,
      secciones: sinAcceso.modulos[1].secciones.map((s) => seccion(s.seccion, 'sin_acceso')),
    }
    const original = formularioDesdeDetalle(sinAcceso)
    const form = formularioDesdeDetalle(sinAcceso)
    cambiarAccesoDocumentos(form, true)
    cambiarRolDocumentos(form, 'contador')
    const cuerpo = cuerpoParaGuardar(original, form)
    assert.equal(cuerpo.modulos[0].rol, 'contador')
    for (const s of form.modulos[1].secciones) assert.equal(s.nivel, s.nivelDelRol, s.seccion)
    assert.equal(nivelDe(form, 'documentos', 'dashboard'), 'edicion')
  })

  it('quitar Documentos manda rol null sin secciones; darlo propone el rol de menos permisos', () => {
    const original = formularioDesdeDetalle(detalle())
    const form = formularioDesdeDetalle(detalle())
    cambiarAccesoDocumentos(form, false)
    assert.deepEqual(cuerpoParaGuardar(original, form), {
      modulos: [{ modulo: 'documentos', rol: null }],
    })

    const sinAcceso = detalle()
    sinAcceso.modulos[1] = {
      modulo: 'documentos',
      rol: null,
      tieneAcceso: false,
      secciones: sinAcceso.modulos[1].secciones.map((s) => seccion(s.seccion, 'sin_acceso')),
    }
    const formSin = formularioDesdeDetalle(sinAcceso)
    cambiarAccesoDocumentos(formSin, true)
    const documentos = formSin.modulos[1]
    assert.equal(documentos.tieneAcceso, true)
    assert.equal(documentos.rol, 'practicante')
    assert.equal(documentos.secciones.find((s) => s.seccion === 'dashboard').nivelDelRol, 'lectura')
  })

  it('Seguimiento nunca manda rol', () => {
    const original = formularioDesdeDetalle(detalle())
    const form = formularioDesdeDetalle(detalle())
    form.modulos[0].rol = 'administrador'
    form.modulos[0].secciones[0].nivel = 'edicion'
    const cuerpo = cuerpoParaGuardar(original, form)
    assert.equal('rol' in cuerpo.modulos[0], false)
  })
})

describe('105: acceso a Monitoreo SAT en el diálogo «Permisos»', () => {
  /** Contador con Monitoreo SAT apagado: la sección sigue mostrando el nivel de su rol. */
  const detalleConSat = (tieneAcceso) => ({
    modulos: [
      ...detalle().modulos,
      {
        modulo: 'sat',
        rol: 'contador',
        tieneAcceso,
        secciones: [seccion('monitoreo', tieneAcceso ? 'lectura' : 'sin_acceso', 'lectura')],
      },
    ],
  })

  it('encender lo deja en el nivel de su rol y apagar en «Sin acceso»', () => {
    const form = formularioDesdeDetalle(detalleConSat(false))
    cambiarAccesoSat(form, true)
    assert.equal(form.modulos.at(-1).tieneAcceso, true)
    assert.equal(nivelDe(form, 'sat', 'monitoreo'), 'lectura')
    cambiarAccesoSat(form, false)
    assert.equal(nivelDe(form, 'sat', 'monitoreo'), 'sin_acceso')
  })

  it('al guardar manda la sección sin rol; apagado y sin cambios no manda nada', () => {
    const original = formularioDesdeDetalle(detalleConSat(false))
    assert.deepEqual(cuerpoParaGuardar(original, formularioDesdeDetalle(detalleConSat(false))), {
      modulos: [],
    })
    const form = formularioDesdeDetalle(detalleConSat(false))
    cambiarAccesoSat(form, true)
    assert.deepEqual(cuerpoParaGuardar(original, form), {
      modulos: [{ modulo: 'sat', secciones: [{ seccion: 'monitoreo', nivel: 'lectura' }] }],
    })
  })

  it('apagarlo después de tenerlo manda la sección en «Sin acceso»', () => {
    const original = formularioDesdeDetalle(detalleConSat(true))
    const form = formularioDesdeDetalle(detalleConSat(true))
    cambiarAccesoSat(form, false)
    assert.deepEqual(cuerpoParaGuardar(original, form), {
      modulos: [{ modulo: 'sat', secciones: [{ seccion: 'monitoreo', nivel: 'sin_acceso' }] }],
    })
  })

  it('el nombre de la sección y el chip del módulo son legibles', () => {
    assert.equal(nombreDeSeccion('sat', 'monitoreo'), 'Monitoreo SAT')
    assert.deepEqual(
      chipsDeModulos({
        modulos: [
          { modulo: 'sat', rol: 'contador' },
          { modulo: 'seguimiento', rol: 'contador' },
        ],
      }),
      ['Seguimiento', 'Monitoreo SAT'],
    )
  })
})

describe('65b: chips y filtro por módulo del directorio', () => {
  const resumen = [
    { id: 1, modulos: [{ modulo: 'seguimiento', rol: 'contador' }], personalizado: false },
    {
      id: 2,
      modulos: [
        { modulo: 'documentos', rol: 'recepcionista' },
        { modulo: 'seguimiento', rol: 'recepcionista' },
      ],
      personalizado: true,
    },
  ]

  it('Seguimiento va sin rol y Documentos con su rol, en ese orden', () => {
    assert.deepEqual(chipsDeModulos(resumen[0]), ['Seguimiento'])
    assert.deepEqual(chipsDeModulos(resumen[1]), ['Seguimiento', 'Documentos · Recepcionista'])
    assert.deepEqual(chipsDeModulos(undefined), [])
  })

  it('filtra las filas por módulo y «todos» no filtra', () => {
    const filas = [{ id: 1 }, { id: 2 }, { id: 3 }]
    const idsDe = (modulo) => filtrarPorModulo(filas, resumen, modulo).map((f) => f.id)
    assert.deepEqual(idsDe('todos'), [1, 2, 3])
    assert.deepEqual(idsDe('seguimiento'), [1, 2])
    assert.deepEqual(idsDe('documentos'), [2])
  })
})

describe('65b: servicio de permisos por cuenta', () => {
  it('lee y guarda con las rutas de Ajustes', async () => {
    const llamadas = []
    const api = {
      async get(url) {
        llamadas.push(['GET', url])
        return url === '/ajustes/usuarios/7/permisos'
          ? { data: { modulos: [] } }
          : { data: { usuarios: [{ id: 7, modulos: [], personalizado: false }] } }
      },
      async put(url, cuerpo) {
        llamadas.push(['PUT', url, cuerpo])
        return { data: { modulos: [] } }
      },
    }
    const servicio = crearAjustesService({ api })
    assert.deepEqual(await servicio.obtenerPermisosDeCuenta(7), { modulos: [] })
    assert.deepEqual(
      await servicio.guardarPermisosDeCuenta(7, [{ modulo: 'documentos', rol: null }]),
      { modulos: [] },
    )
    assert.equal((await servicio.listarResumenPermisos())[0].id, 7)
    assert.deepEqual(llamadas, [
      ['GET', '/ajustes/usuarios/7/permisos'],
      ['PUT', '/ajustes/usuarios/7/permisos', { modulos: [{ modulo: 'documentos', rol: null }] }],
      ['GET', '/ajustes/usuarios/permisos'],
    ])
  })

  it('rechaza respuestas sin la lista esperada', async () => {
    const api = { get: async () => ({ data: {} }), put: async () => ({ data: {} }) }
    const servicio = crearAjustesService({ api })
    const inesperada = (e) => e.estado === 'respuesta_inesperada'
    await assert.rejects(() => servicio.obtenerPermisosDeCuenta(1), inesperada)
    await assert.rejects(() => servicio.listarResumenPermisos(), inesperada)
    await assert.rejects(() => servicio.guardarPermisosDeCuenta(1, []), inesperada)
  })
})

describe('65b: pantallas', () => {
  const directorio = leer('../src/pages/CountersDirectoryPage.vue')
  const router = leer('../src/router/index.js')
  const ajustes = leer('../src/pages/AjustesPage.vue')
  const dialogoExiste = existsSync(ruta('../src/components/PermisosUsuarioDialog.vue'))
  const dialogo = dialogoExiste ? leer('../src/components/PermisosUsuarioDialog.vue') : ''

  it('el directorio ofrece «Permisos» solo a administrador y sistemas, y nunca en la fila propia', () => {
    assert.match(directorio, /label="Permisos"/)
    assert.match(directorio, /icon="admin_panel_settings"/)
    assert.match(
      directorio,
      /puedeGestionarPermisos = computed\(\s*\(\) => session\.esAdministrador \|\| session\.esUsuarioSistema/,
    )
    assert.match(directorio, /Number\(fila\.id\) !== Number\(session\.id\)/)
    assert.match(directorio, /:aria-label="`Permisos de \$\{props\.row\.nombre\}`"/)
    assert.match(directorio, /<PermisosUsuarioDialog/)
  })

  it('el directorio muestra chips de módulos, «Permisos personalizados» y filtra por módulo', () => {
    assert.match(directorio, /Permisos personalizados/)
    assert.match(directorio, /<ModulosDeCuenta :resumen="resumenDe\(props\.row\.id\)"/)
    const chips = leer('../src/components/ModulosDeCuenta.vue')
    assert.match(chips, /chipsDeModulos\(resumen\)/)
    assert.match(chips, /Permisos personalizados/)
    assert.match(directorio, /v-model="filtros\.modulo"/)
    assert.match(directorio, /filtrarPorModulo\(/)
    assert.match(directorio, /listarResumenPermisos/)
  })

  it('la columna «Módulos» se oculta bajo 1024 px y sus chips bajan al rol, para que la tabla no desborde', () => {
    assert.match(
      directorio,
      /name: 'modulos'[^}]*classes: 'directory-modulos gt-sm'[^}]*headerClasses: 'gt-sm'/,
    )
    assert.match(directorio, /#body-cell-rol[\s\S]*?class="directory-modulos__bajo-rol lt-md"/)
  })

  it('el diálogo sigue el patrón de formularios en diálogo', () => {
    assert.ok(dialogoExiste, 'existe PermisosUsuarioDialog.vue')
    assert.match(dialogo, /Permisos de \{\{ cuenta\?\.nombre \}\}/)
    assert.match(dialogo, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(dialogo, /@shake="pedirDescartar"/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.match(dialogo, /transition-show="dialogo-entra"/)
    assert.match(dialogo, /transition-hide="dialogo-sale"/)
    assert.match(dialogo, /boton-presionable/)
    assert.match(dialogo, /Restablecer según el rol/)
    assert.match(dialogo, /Tiene acceso/)
    assert.match(dialogo, /Según su rol:/)
    assert.match(dialogo, /Su rol general es/)
  })

  it('el diálogo limpia su estado al cerrar y carga antes de mostrarse, con Guardar apagado mientras carga', () => {
    assert.match(dialogo, /@before-show="cargar"/)
    assert.doesNotMatch(dialogo, /@show="cargar"/)
    assert.match(dialogo, /@hide="limpiar"/)
    assert.match(
      dialogo,
      /const limpiar = \(\) => \{[^}]*form\.value = null[^}]*original\.value = null/,
    )
    assert.match(dialogo, /:disable="cargando \|\| Boolean\(error\) \|\| !form"/)
  })

  it('el diálogo no lleva colores hexadecimales sueltos', () => {
    assert.doesNotMatch(dialogo, /#[0-9a-fA-F]{3,8}\b/)
  })

  it('Ajustes ya no tiene la pestaña «Acceso a módulos» y ?tab=accesos cae en usuarios', () => {
    assert.doesNotMatch(ajustes, /Acceso a módulos/)
    assert.doesNotMatch(ajustes, /AccesoDocumentosPage/)
    assert.doesNotMatch(ajustes, /veAccesos/)
    assert.doesNotMatch(ajustes, /name="accesos"/)
    assert.match(ajustes, /return 'usuarios'/)
  })

  it('/documentos/accesos redirige a Usuarios y la pantalla vieja ya no existe', () => {
    const inicio = router.indexOf("path: 'documentos/accesos'")
    assert.ok(inicio >= 0)
    const bloque = router.slice(inicio, router.indexOf('\n      },', inicio))
    assert.match(bloque, /redirect: \{ name: 'ajustes', query: \{ tab: 'usuarios' \} \}/)
    assert.equal(
      existsSync(ruta('../src/modulos/documentos/pages/AccesoDocumentosPage.vue')),
      false,
    )
  })

  it('nada del frontend usa ya GET /doc/usuarios ni PUT /doc/usuarios/:id/rol', () => {
    const api = leer('../src/modulos/documentos/servicios/api.js')
    assert.doesNotMatch(api, /\/usuarios/)
    assert.doesNotMatch(api, /obtenerAccesosDocumentos|cambiarAccesoDocumentos/)
  })
})
