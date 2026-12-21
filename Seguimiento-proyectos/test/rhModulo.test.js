// Rebanada 139: esqueleto del módulo «Recursos Humanos» (`rh`). Sin lógica de negocio: el módulo existe en el
// selector, el menú, el router y el diálogo «Permisos», con una pantalla mínima por sección.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  DATOS_MODULO,
  MODULOS,
  RUTA_RH,
  SECCIONES_RH,
  opcionesRh,
  rolRhDe,
  tieneAccesoRh,
  vistaInicialRh,
} from '../src/utils/modulos.js'
import {
  CATALOGO,
  ROLES_QUE_PUEDEN_RECIBIR,
  quienesPuedenRecibir,
} from '../src/utils/permisosCatalogo.js'
import {
  NOMBRES_MODULO,
  OPCIONES_ROL_RH,
  cambiarAccesoRh,
  cambiarRolRh,
  chipsDeModulos,
  cuerpoParaGuardar,
  formularioDesdeDetalle,
  nombreDeSeccion,
  notaDeSeccion,
  opcionesDeNivel,
} from '../src/utils/permisosUsuario.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8').replace(/\r\n/g, '\n')
const requerir = createRequire(import.meta.url)

const SEGUIMIENTO = { modulo: 'seguimiento', rol: null }

/** Sesión con los niveles de un rol de Recursos Humanos, como los entrega el backend. */
const sesionRh = (rol, permisos) => ({
  modulos: [SEGUIMIENTO, ...(rol ? [{ modulo: 'rh', rol }] : [])],
  permisos: { rh: permisos },
})
const COMO_RH = {
  mis_solicitudes: 'edicion',
  aprobaciones: 'edicion',
  incapacidades: 'edicion',
  calendario_ausencias: 'lectura',
  vacaciones_ajustes: 'edicion',
}
const COMO_EMPLEADO = {
  mis_solicitudes: 'edicion',
  aprobaciones: 'sin_acceso',
  incapacidades: 'sin_acceso',
  calendario_ausencias: 'lectura',
  vacaciones_ajustes: 'sin_acceso',
}

describe('139: catálogo de Recursos Humanos en el frontend', () => {
  it('es igual al del backend (roles, secciones, niveles y quién puede recibir cada sección)', () => {
    const backend = requerir('../../Backend/src/config/permisos.js')
    assert.deepEqual(CATALOGO.rh, backend.CATALOGO.rh)
    assert.deepEqual(ROLES_QUE_PUEDEN_RECIBIR.rh, backend.ROLES_QUE_PUEDEN_RECIBIR.rh)
    for (const seccion of Object.keys(CATALOGO.rh.secciones)) {
      assert.equal(
        quienesPuedenRecibir('rh', seccion),
        backend.quienesPuedenRecibir('rh', seccion),
        seccion,
      )
    }
  })

  it('las secciones de gestión no las recibe un empleado y el diálogo lo explica', () => {
    assert.equal(
      opcionesDeNivel('rh', 'empleado', 'aprobaciones', 'sin_acceso').filter((o) => !o.disable)
        .length,
      1,
    )
    assert.match(notaDeSeccion('rh', 'empleado', 'aprobaciones'), /personal de Recursos Humanos/)
    assert.equal(notaDeSeccion('rh', 'rh', 'aprobaciones'), '')
  })

  it('el módulo y sus secciones tienen nombre legible', () => {
    assert.equal(NOMBRES_MODULO.rh, 'Recursos Humanos')
    for (const seccion of Object.keys(CATALOGO.rh.secciones)) {
      assert.notEqual(nombreDeSeccion('rh', seccion), seccion, seccion)
    }
    assert.deepEqual(
      OPCIONES_ROL_RH.map((o) => o.value),
      ['rh', 'empleado'],
    )
  })
})

describe('139: acceso y menú de Recursos Humanos', () => {
  it('el selector lo describe con su nombre, descripción e icono', () => {
    assert.equal(MODULOS.rh, 'rh')
    assert.equal(RUTA_RH, '/rh')
    assert.deepEqual(DATOS_MODULO.rh, {
      nombre: 'Recursos Humanos',
      descripcion: 'Permisos, vacaciones e incapacidades del equipo',
      icono: 'groups',
    })
  })

  it('cada sección del catálogo tiene su opción de menú, en orden y con su ruta', () => {
    assert.deepEqual(
      SECCIONES_RH.map((s) => s.seccion),
      Object.keys(CATALOGO.rh.secciones),
    )
    for (const s of SECCIONES_RH) {
      assert.match(s.path, /^\/rh\//, s.seccion)
      assert.ok(s.nombre && s.descripcion && s.icono && s.ariaLabel, s.seccion)
    }
  })

  it('RH ve las cinco opciones y el empleado solo las suyas', () => {
    assert.equal(opcionesRh(sesionRh('rh', COMO_RH)).length, 5)
    assert.deepEqual(
      opcionesRh(sesionRh('empleado', COMO_EMPLEADO)).map((o) => o.seccion),
      ['mis_solicitudes', 'calendario_ausencias'],
    )
  })

  it('entra quien tiene el módulo y alguna sección con acceso', () => {
    assert.equal(tieneAccesoRh(sesionRh('rh', COMO_RH)), true)
    assert.equal(tieneAccesoRh(sesionRh('empleado', COMO_EMPLEADO)), true)
  })

  it('no entra sin el módulo, con todo en sin_acceso ni sin sesión', () => {
    assert.equal(tieneAccesoRh(sesionRh(null, COMO_RH)), false)
    const apagado = Object.fromEntries(Object.keys(COMO_RH).map((s) => [s, 'sin_acceso']))
    assert.equal(tieneAccesoRh(sesionRh('empleado', apagado)), false)
    assert.equal(tieneAccesoRh(null), false)
  })

  it('la vista inicial es la primera sección con acceso', () => {
    assert.equal(vistaInicialRh(sesionRh('rh', COMO_RH)), 'rh-mis-solicitudes')
    assert.equal(
      vistaInicialRh(sesionRh('empleado', { ...COMO_EMPLEADO, mis_solicitudes: 'sin_acceso' })),
      'rh-calendario-ausencias',
    )
    assert.equal(vistaInicialRh(sesionRh(null, {})), null)
  })

  it('el rol del módulo sale con su nombre legible', () => {
    assert.equal(rolRhDe([SEGUIMIENTO, { modulo: 'rh', rol: 'rh' }]), 'RH')
    assert.equal(rolRhDe([{ modulo: 'rh', rol: 'empleado' }]), 'Empleado')
    assert.equal(rolRhDe([SEGUIMIENTO]), null)
    assert.equal(rolRhDe(undefined), null)
  })
})

describe('139: diálogo «Permisos» con Recursos Humanos', () => {
  const detalle = (tieneAcceso, rol = null) => ({
    modulos: [
      {
        modulo: 'rh',
        rol,
        tieneAcceso,
        secciones: Object.entries(COMO_EMPLEADO).map(([seccion, nivel]) => ({
          seccion,
          nivel: tieneAcceso ? nivel : 'sin_acceso',
          nivelDelRol: tieneAcceso ? nivel : 'sin_acceso',
          personalizado: false,
        })),
      },
    ],
  })

  it('dar acceso propone el rol de menos permisos (empleado) y sus niveles', () => {
    const form = formularioDesdeDetalle(detalle(false))
    cambiarAccesoRh(form, true)
    const m = form.modulos[0]
    assert.equal(m.tieneAcceso, true)
    assert.equal(m.rol, 'empleado')
    assert.equal(m.secciones.find((s) => s.seccion === 'mis_solicitudes').nivel, 'edicion')
    assert.equal(m.secciones.find((s) => s.seccion === 'aprobaciones').nivel, 'sin_acceso')
  })

  it('cambiar el rol a rh recalcula los niveles y el PUT manda rol y todas las secciones', () => {
    const original = formularioDesdeDetalle(detalle(true, 'empleado'))
    const form = formularioDesdeDetalle(detalle(true, 'empleado'))
    cambiarRolRh(form, 'rh')
    assert.equal(
      form.modulos[0].secciones.find((s) => s.seccion === 'aprobaciones').nivel,
      'edicion',
    )
    const cuerpo = cuerpoParaGuardar(original, form)
    assert.equal(cuerpo.modulos[0].modulo, 'rh')
    assert.equal(cuerpo.modulos[0].rol, 'rh')
    assert.equal(cuerpo.modulos[0].secciones.length, 5)
  })

  it('quitar el acceso manda rol null; sin acceso y sin cambios no manda nada', () => {
    const original = formularioDesdeDetalle(detalle(true, 'empleado'))
    const form = formularioDesdeDetalle(detalle(true, 'empleado'))
    cambiarAccesoRh(form, false)
    assert.deepEqual(cuerpoParaGuardar(original, form), { modulos: [{ modulo: 'rh', rol: null }] })
    const apagado = formularioDesdeDetalle(detalle(false))
    assert.deepEqual(cuerpoParaGuardar(apagado, formularioDesdeDetalle(detalle(false))), {
      modulos: [],
    })
  })

  it('el chip del directorio dice «Recursos Humanos · Empleado»', () => {
    assert.deepEqual(chipsDeModulos({ modulos: [{ modulo: 'rh', rol: 'empleado' }] }), [
      'Recursos Humanos · Empleado',
    ])
  })

  it('el diálogo tiene su interruptor y su selector de rol', () => {
    const dialogo = leer('../src/components/PermisosUsuarioDialog.vue')
    assert.match(dialogo, /v-else-if="modulo\.modulo === 'rh'" class="permisos-modulo__controles"/)
    assert.match(dialogo, /cambiarAccesoRh\(form, valor\)/)
    assert.match(dialogo, /cambiarRolRh\(form, rol\)/)
    assert.match(dialogo, /:options="OPCIONES_ROL_RH"/)
    assert.match(dialogo, /label="Rol en RH"/)
  })
})

describe('139: pantallas, rutas y menú de Recursos Humanos', () => {
  const router = leer('../src/router/index.js')
  const layout = leer('../src/layouts/MaquetaLayout.vue')
  const selector = leer('../src/pages/ModulosPage.vue')
  const PAGINAS = [
    'MisSolicitudesPage',
    'AprobacionesPage',
    'IncapacidadesPage',
    'CalendarioAusenciasPage',
    'VacacionesAjustesPage',
  ]

  it('cada sección tiene una ruta con su módulo y su sección declarados', () => {
    for (const s of SECCIONES_RH) {
      const patron = new RegExp(
        `rutaRh\\(\\s*'${s.path.replace('/rh/', '')}',\\s*'${s.ruta}',[\\s\\S]{0,160}?'${s.seccion}'`,
      )
      assert.match(router, patron, s.seccion)
    }
    assert.match(router, /meta: \{ requiereSesion: true, modulo: MODULOS\.rh, seccion, titulo \}/)
  })

  it('/rh redirige a la primera sección con acceso y no manda a documentos a quien no tiene seguimiento', () => {
    assert.match(
      router,
      /path: 'rh',\s+name: 'rh',\s+redirect: \(\) => \{\s+const vista = vistaInicialRh\(useSessionStore\(\)\)/,
    )
    assert.match(
      router,
      /!\[MODULOS\.documentos, MODULOS\.sat, MODULOS\.rh\]\.includes\(to\.meta\.modulo\)/,
    )
  })

  it('hay una página mínima por sección, dentro de un q-card y con texto claro', () => {
    for (const nombre of PAGINAS) {
      const archivo = `../src/modulos/rh/pages/${nombre}.vue`
      assert.ok(existsSync(ruta(archivo)), nombre)
      // Rebanada 140: Mis solicitudes y Aprobaciones ya tienen su pantalla real (`rhSolicitudes140.test.js`).
      // Rebanada 141: Ajustes de vacaciones también (`rhVacaciones141.test.js`).
      // Rebanada 142: Incapacidades también (`rhIncapacidades142.test.js`).
      if (
        [
          'MisSolicitudesPage',
          'AprobacionesPage',
          'VacacionesAjustesPage',
          'IncapacidadesPage',
        ].includes(nombre)
      )
        continue
      assert.match(leer(archivo), /<SeccionPronto/, nombre)
    }
    const componente = leer('../src/modulos/rh/components/SeccionPronto.vue')
    assert.match(componente, /<q-card/)
    assert.match(componente, /Esta sección estará disponible pronto\./)
    assert.doesNotMatch(componente, /#[0-9a-fA-F]{3,8}\b/, 'colores solo desde la paleta')
    assert.match(componente, /@media \(max-width: 599px\)/)
  })

  it('el selector tiene la tarjeta del módulo con su rol', () => {
    assert.match(selector, /clave: MODULOS\.rh,[\s\S]{0,260}?tieneAcceso: tieneAccesoRh\(session\)/)
    assert.match(selector, /destino: RUTA_RH/)
    assert.match(selector, /rol: rolRhDe\(session\.modulos\)/)
  })

  it('el menú (dock y barra inferior) cambia con el módulo y «Mi perfil» lo conserva', () => {
    assert.match(
      layout,
      /const enRh = computed\(\(\) => route\.meta\?\.modulo === MODULOS\.rh \|\| desdeRh\.value\)/,
    )
    assert.match(layout, /route\.name === 'mi-perfil' && route\.query\.desde === 'rh'/)
    assert.match(layout, /enRh\.value\s+\? \{ desde: 'rh' \}\s+: undefined/)
    assert.match(layout, /if \(enRh\.value\) \{\s+return opcionesRhDelMenu\.value/)
    assert.match(
      layout,
      /\{ clave: MODULOS\.rh, tieneAcceso: tieneAccesoRh\(session\), destino: RUTA_RH \}/,
    )
    assert.match(layout, /\? 'Recursos Humanos'/)
  })

  it('las opciones del menú llevan nombre accesible y el dock las muestra con tooltip', () => {
    const dock = leer('../src/components/MenuDock.vue')
    assert.match(dock, /<q-tooltip/)
    assert.match(dock, /:aria-label="opcion\.ariaLabel/)
  })
})
