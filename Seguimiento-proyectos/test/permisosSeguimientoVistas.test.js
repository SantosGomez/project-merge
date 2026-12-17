import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  SECCIONES_SEGUIMIENTO,
  opcionesSeguimiento,
  rutaPrincipalSeguimiento,
  seccionDeRuta,
  tieneAccesoSeguimiento,
} from '../src/utils/modulos.js'
import { RUTA_PRINCIPAL_POR_ROL } from '../src/utils/constants.js'
import { nivelPorOmision } from '../src/utils/permisosCatalogo.js'

/*
 * Rebanada 65d: los niveles por sección (sin_acceso, lectura, edicion) gobiernan el módulo de Seguimiento
 * en el frontend: menú (dock y lateral), guardia de rutas, pantalla principal y acciones de cada vista.
 */

const leer = (ruta) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8')
const plantillaDe = (fuente) => fuente.split('<script')[0]

const ROLES = [
  'administrador',
  'contador',
  'auxiliar',
  'recepcionista',
  'administrativo',
  'usuarios_de_sistema',
]

/** Sesión con los niveles que da el rol por omisión, más las excepciones que se indiquen. */
const sesionDe = (rol, excepciones = {}) => ({
  rol,
  permisos: {
    seguimiento: Object.fromEntries(
      SECCIONES_SEGUIMIENTO.map(({ seccion }) => [
        seccion,
        excepciones[seccion] ?? nivelPorOmision('seguimiento', rol, seccion),
      ]),
    ),
  },
})

const nombresDe = (sesion) => opcionesSeguimiento(sesion).map((o) => o.ruta)

describe('menú de Seguimiento por sección (oráculo: el menú de siempre de cada rol)', () => {
  const MENU_DE_HOY = {
    administrador: ['admin-dashboard', 'auditorias', 'cumplimientos', 'juntas', 'honorarios'],
    contador: ['contador-dashboard', 'contador-casos', 'auditorias', 'cumplimientos', 'juntas'],
    auxiliar: ['contador-dashboard', 'contador-casos', 'juntas'],
    recepcionista: ['juntas', 'admin-directorio'],
    administrativo: ['juntas', 'honorarios'],
    usuarios_de_sistema: ['juntas'],
  }
  for (const rol of ROLES) {
    it(`sin excepciones, ${rol} ve las mismas opciones y en el mismo orden`, () => {
      assert.deepEqual(nombresDe(sesionDe(rol)), MENU_DE_HOY[rol])
    })
  }

  it('una sección en sin_acceso se oculta y una subida se muestra', () => {
    assert.deepEqual(nombresDe(sesionDe('contador', { auditorias: 'sin_acceso' })), [
      'contador-dashboard',
      'contador-casos',
      'cumplimientos',
      'juntas',
    ])
    assert.deepEqual(nombresDe(sesionDe('recepcionista', { mi_trabajo: 'lectura' })), [
      'contador-casos',
      'juntas',
      'admin-directorio',
    ])
    assert.deepEqual(nombresDe(sesionDe('contador', { resumen_equipo: 'lectura' })), [
      'admin-dashboard',
      'contador-dashboard',
      'contador-casos',
      'auditorias',
      'cumplimientos',
      'juntas',
    ])
  })

  it('el directorio no se ofrece al administrador ni a sistemas: lo usan desde Ajustes', () => {
    assert.ok(
      !nombresDe(sesionDe('administrador', { directorio: 'lectura' })).includes('admin-directorio'),
    )
    assert.ok(
      !nombresDe(sesionDe('usuarios_de_sistema', { directorio: 'lectura' })).includes(
        'admin-directorio',
      ),
    )
    assert.ok(
      nombresDe(sesionDe('contador', { directorio: 'lectura' })).includes('admin-directorio'),
    )
  })

  it('cada opción tiene texto, icono y nombre accesible', () => {
    for (const o of SECCIONES_SEGUIMIENTO) {
      assert.ok(o.nombre && o.descripcion && o.icono)
      assert.match(o.ariaLabel, /^Ir al? /)
      assert.equal(seccionDeRuta(o.ruta), o.seccion)
    }
    assert.equal(seccionDeRuta('perfil'), undefined)
  })
})

describe('pantalla principal y acceso a Seguimiento', () => {
  it('sin excepciones, cada rol llega a su pantalla de siempre (sistemas, a Mi Calendario, 73)', () => {
    for (const rol of ROLES) {
      const esperado = rol === 'usuarios_de_sistema' ? '/juntas' : RUTA_PRINCIPAL_POR_ROL[rol]
      assert.equal(rutaPrincipalSeguimiento(sesionDe(rol)), esperado, rol)
    }
  })

  it('si pierde la sección de su pantalla principal, llega a la primera con acceso', () => {
    assert.equal(
      rutaPrincipalSeguimiento(sesionDe('administrador', { resumen_equipo: 'sin_acceso' })),
      '/auditorias',
    )
    assert.equal(
      rutaPrincipalSeguimiento(sesionDe('contador', { mi_trabajo: 'sin_acceso' })),
      '/contador/dashboard',
    )
    assert.equal(
      rutaPrincipalSeguimiento(sesionDe('recepcionista', { calendario: 'sin_acceso' })),
      '/admin/directorio',
    )
  })

  it('sistemas entra a Mi Calendario y conserva Ajustes si no le queda ninguna sección (73)', () => {
    assert.equal(rutaPrincipalSeguimiento(sesionDe('usuarios_de_sistema')), '/juntas')
    assert.equal(
      rutaPrincipalSeguimiento(sesionDe('usuarios_de_sistema', { calendario: 'sin_acceso' })),
      '/ajustes',
    )
    assert.equal(rutaPrincipalSeguimiento({ rol: 'cliente', permisos: {} }), null)
    assert.equal(rutaPrincipalSeguimiento(null), null)
  })

  it('tieneAccesoSeguimiento: con permisos basta una sección; sistemas entra si le subieron una', () => {
    const modulos = [{ modulo: 'seguimiento', rol: null }]
    assert.equal(tieneAccesoSeguimiento(modulos, 'contador', sesionDe('contador').permisos), true)
    const sinNada = Object.fromEntries(
      SECCIONES_SEGUIMIENTO.map(({ seccion }) => [seccion, 'sin_acceso']),
    )
    assert.equal(tieneAccesoSeguimiento(modulos, 'contador', { seguimiento: sinNada }), false)
    assert.equal(
      tieneAccesoSeguimiento(
        modulos,
        'usuarios_de_sistema',
        sesionDe('usuarios_de_sistema').permisos,
      ),
      true,
    )
    assert.equal(
      tieneAccesoSeguimiento(modulos, 'usuarios_de_sistema', { seguimiento: sinNada }),
      false,
    )
    assert.equal(
      tieneAccesoSeguimiento(
        modulos,
        'usuarios_de_sistema',
        sesionDe('usuarios_de_sistema', { calendario: 'lectura' }).permisos,
      ),
      true,
    )
  })

  it('sin permisos de la sesión se decide por el rol, como antes', () => {
    assert.equal(tieneAccesoSeguimiento([], 'contador'), true)
    assert.equal(tieneAccesoSeguimiento([], 'usuarios_de_sistema'), false)
    assert.equal(tieneAccesoSeguimiento([{ modulo: 'documentos' }], 'contador'), false)
  })
})

describe('router y guardia', () => {
  const router = leer('../src/router/index.js')

  it('cada vista de Seguimiento declara su sección', () => {
    const PARES = [
      ['admin-dashboard', 'resumen_equipo'],
      ['admin-directorio', 'directorio'],
      ['auditorias', 'auditorias'],
      ['auditoria-ficha', 'auditorias'],
      ['cumplimientos', 'cumplimientos'],
      ['juntas', 'calendario'],
      ['contador-casos', 'mi_trabajo'],
      ['contador-dashboard', 'mi_resumen'],
    ]
    for (const [nombre, seccion] of PARES) {
      const inicio = router.indexOf(`name: '${nombre}'`)
      assert.ok(inicio > 0, nombre)
      const bloque = router.slice(inicio, inicio + 700)
      assert.match(
        bloque,
        new RegExp(`modulo: MODULOS\\.seguimiento,\\s*seccion: '${seccion}'`),
        nombre,
      )
    }
  })

  it('con sección declarada el perfil por rol no bloquea y el nivel de la sesión decide', () => {
    // Ajustes (75) también deja pasar sin perfil a quien tiene «Modificar clientes (Ajustes)».
    assert.match(
      router,
      /perfil: to\.meta\.seccion \|\| abreAjustes \? null : \(to\.meta\.perfil \?\? null\)/,
    )
    assert.match(
      router,
      /if \(to\.meta\.seccion\) \{[^}]*nivelDeSeccionSeguimiento\(sesion, to\.meta\.seccion\)\s*: nivelEn\(sesion, to\.meta\.modulo, to\.meta\.seccion\)\s*if \(nivel === 'sin_acceso'\) accessDenied\.value = true/,
    )
  })

  it('«Mi perfil» y Ajustes no llevan sección: siguen con el rol', () => {
    const perfil = router.slice(
      router.indexOf("name: 'mi-perfil'"),
      router.indexOf("name: 'contador-dashboard'"),
    )
    assert.doesNotMatch(perfil, /seccion:/)
    const ajustes = router.slice(
      router.indexOf("name: 'ajustes'"),
      router.indexOf("path: '/cambiar-contrasena'"),
    )
    assert.doesNotMatch(ajustes, /seccion:/)
  })

  it('el aviso de acceso denegado vuelve a la primera sección con acceso y explica el motivo', () => {
    const aviso = leer('../src/components/AccessDenied.vue')
    assert.match(aviso, /sesion\.pantallaPrincipal/)
    assert.match(aviso, /enSeccionDeSeguimiento/)
    assert.match(aviso, /no tiene acceso a esta sección/)
    const sesion = leer('../src/stores/session.js')
    assert.match(sesion, /pantallaPrincipal: \(state\) => rutaPrincipalSeguimiento\(state\)/)
  })
})

describe('menú lateral y dock', () => {
  const layout = leer('../src/layouts/MaquetaLayout.vue').replace(/\r\n/g, '\n')
  const plantilla = plantillaDe(layout)

  it('cada opción del menú lateral solo sale si la sección tiene acceso', () => {
    for (const [ruta, seccion] of [
      ['admin-dashboard', 'resumen_equipo'],
      ['contador-dashboard', 'mi_resumen'],
      ['contador-casos', 'mi_trabajo'],
      ['admin-directorio', 'directorio'],
    ]) {
      assert.match(
        plantilla,
        new RegExp(`:to="\\{ name: '${ruta}' \\}"\\s*v-if="veSeccion\\('${seccion}'\\)"`),
        ruta,
      )
    }
    // Auditorías y calendario salen en dos o tres bloques de rol: todas llevan la condición.
    assert.equal((plantilla.match(/v-if="veSeccion\('calendario'\)"/g) ?? []).length, 5)
    assert.equal((plantilla.match(/v-if="veSeccion\('auditorias'\)"/g) ?? []).length, 1)
    assert.match(plantilla, /v-if="session\.esContador"\s*v-show="veSeccion\('auditorias'\)"/)
  })

  it('las secciones subidas con una excepción salen en «Otras secciones», sin tooltip', () => {
    assert.match(plantilla, /<template v-if="opcionesExtraSeguimiento\.length > 0">/)
    const bloque = plantilla.slice(
      plantilla.indexOf('opcionesExtraSeguimiento.length > 0'),
      plantilla.indexOf('Unión con documentos: menú'),
    )
    assert.match(bloque, /Otras secciones/)
    assert.doesNotMatch(bloque, /<q-tooltip/)
    assert.match(
      layout,
      /nivelPorOmision\(MODULOS\.seguimiento, session\.rol, opcion\.seccion\) === 'sin_acceso'/,
    )
  })

  it('Honorarios no se repite en «Otras secciones» cuando el menú del rol ya lo trae (contador con excepción)', () => {
    assert.match(
      layout,
      /const yaEstaEnElMenuDelRol = \(opcion\) =>\s+opcion\.seccion === 'honorarios' && \(session\.trabajaCasos \|\| session\.esAdministrativo\)/,
    )
    assert.match(layout, /!yaEstaEnElMenuDelRol\(opcion\)/)
    // El dock agrega Honorarios en la rama de quien trabaja casos y en la del administrativo.
    assert.match(layout, /lista\.push\(calendario, honorarios\)/)
  })

  it('el dock oculta lo que está en sin_acceso y agrega lo subido (mismas opciones que el menú lateral)', () => {
    assert.match(
      layout,
      /lista\.filter\(\(o\) => veSeccion\(seccionDeRuta\(o\.clave\)\)\),\s*\.\.\.opcionesExtraSeguimiento\.value/,
    )
    assert.match(
      layout,
      /const veSeccion = \(seccion\) =>\s+seccion === 'honorarios'\s+\? puedeVerHonorarios\(session\)\s+: nivelDeSeccionSeguimiento\(session, seccion\) !== 'sin_acceso'/,
    )
  })
})

describe('acciones de escritura según el nivel', () => {
  const NIVEL = (seccion) =>
    new RegExp(`nivelEn\\(session, 'seguimiento', '${seccion}'\\) === 'edicion'`)
  const NO_EDICION = (seccion) =>
    new RegExp(`nivelEn\\(session, 'seguimiento', '${seccion}'\\) !== 'edicion'`)

  it('«Mi trabajo»: con lectura no registra, no edita, no pasa ni cambia el estado', () => {
    const fuente = leer('../src/pages/MyCasesPage.vue')
    const plantilla = plantillaDe(fuente)
    assert.match(fuente, NO_EDICION('mi_trabajo'))
    assert.match(plantilla, /<AvisoSoloLectura[^>]*v-if="soloConsulta"/)
    assert.match(plantilla, /<q-btn\s+v-if="!soloConsulta"\s+class="my-cases-page__register-btn/)
    assert.match(plantilla, /:solo-consulta="soloConsulta"/)
    assert.match(plantilla, /casosSinCliente\.length > 0 && !soloConsulta/)
    assert.equal(
      (plantilla.match(/v-show="!soloConsulta"/g) ?? []).length,
      3,
      'selectores de registro y vacío',
    )
    assert.match(fuente, /const abrirRegistro = \(\) => \{\s*if \(soloConsulta\.value\) return/)
  })

  it('CasoItem en consulta: texto de estado, sin estrella, sin «Pasar a…» ni «Editar», con «Ver»', () => {
    const fuente = leer('../src/components/CasoItem.vue').replace(/\r\n/g, '\n')
    assert.match(fuente, /soloConsulta: \{\s*type: Boolean/)
    assert.match(fuente, /<q-select\s+v-if="!soloConsulta"\s+dense/)
    assert.match(fuente, /<span v-else class="caso-item__estado-fijo">/)
    assert.match(fuente, /avatar\s+v-show="!soloConsulta"\s+class="caso-item__estrella"/)
    assert.match(fuente, /v-if="destinosPasar\.length > 0"\s*v-show="!soloConsulta"/)
    assert.match(fuente, /v-if="!soloCambiaEstado"\s*v-show="!soloConsulta"\s*flat/)
    assert.match(fuente, /label="Ver"/)
  })

  it('«Mi resumen»: la agenda y «Mi equipo» solo consultan sin «Mi trabajo» en edición; auditorías con acceso', () => {
    const pagina = leer('../src/pages/ContadorDashboardPage.vue')
    assert.match(pagina, NO_EDICION('mi_trabajo'))
    assert.match(pagina, /:solo-consulta="soloConsulta"/)
    assert.match(pagina, /v-if="pestana === 'casos' && veMiTrabajo"/)
    assert.match(pagina, /route\.query\.tab !== 'auditorias' \|\| veAuditorias\.value/)
    const agenda = leer('../src/components/AgendaCasos.vue')
    assert.match(agenda, /:clickable="!soloConsulta"/)
    assert.match(agenda, /v-if="!soloConsulta && accionRapidaEstado\(caso\.estado\)"/)
    const equipo = leer('../src/components/MiEquipo.vue')
    assert.match(equipo, NO_EDICION('mi_trabajo'))
    assert.match(equipo, /<q-btn\s+v-if="!soloConsulta"\s+flat/)
    assert.match(equipo, /:solo-consulta="soloConsulta"/)
  })

  it('«Resumen del equipo»: asignar y cambiar prioridad piden edición; la pestaña de auditorías, acceso a ellas', () => {
    const pagina = leer('../src/pages/AdminDashboardPage.vue')
    assert.match(pagina, NIVEL('resumen_equipo'))
    // 65e: el auxiliar tiene su propio aviso; el de solo lectura pasa a `v-else-if`.
    assert.match(pagina, /<AvisoSoloLectura\s+v-else-if="!puedeEditar"/)
    assert.equal(
      (pagina.match(/:puede-cambiar-prioridad="puedeEditar"/g) ?? []).length,
      2,
      'las dos vistas del detalle',
    )
    // 105: asignar un caso nuevo sigue siendo solo de «Resumen del equipo» en edición, no del despacho.
    assert.match(pagina, /v-show="puedeAsignarCaso"/)
    assert.match(pagina, /v-show="puedeAsignarAuditoria"/)
    assert.match(pagina, /v-show="veAuditorias"/)
    assert.match(pagina, /veAuditorias\.value \? listarAuditorias\(\) : Promise\.resolve\(\[\]\)/)
    const detalle = leer('../src/components/DetalleContador.vue')
    assert.match(detalle, /puedeCambiarPrioridad: \{ type: Boolean, default: true \}/)
  })

  it('«Auditorías» y su ficha: con lectura no se registra, no se edita y el chat solo se lee', () => {
    const lista = leer('../src/pages/AuditoriasPage.vue')
    assert.match(lista, NIVEL('auditorias'))
    assert.match(lista, /<AvisoSoloLectura\s+v-if="!puedeEditar"/)
    assert.match(lista, /v-if="puedeEditar"\s+class="auditorias-page__register-btn/)
    assert.match(lista, /auditoriasSinCliente\.length > 0 && puedeEditar/)
    assert.match(lista, /:solo-lectura="soloConsultaDe\(chatAbierto\)"/) // 105: por auditoría
    assert.match(lista, /session\.esAdministrador && puedeEditar\.value \? listCounters\(\)/)
    assert.match(leer('../src/components/AuditoriaItem.vue'), /v-if="!soloConsulta"\s+flat/)
    assert.match(
      leer('../src/components/AuditoriasTabla.vue'),
      /v-if="!soloConsulta && !consultaPorFila\?\.\(props\.row\)"\s+flat/,
    )

    const ficha = leer('../src/pages/AuditoriaFichaPage.vue')
    assert.match(ficha, NIVEL('auditorias'))
    // 105: en la ficha, `puedeEditarEsta` suma «puedeEditar» y no ser una auditoría ajena del despacho.
    assert.match(ficha, /<AvisoSoloLectura\s+v-if="!puedeEditarEsta"/)
    assert.match(ficha, /v-if="puedeEditarEsta"\s+flat/)
    assert.match(ficha, /:solo-lectura="!puedeEditarEsta"/)
    assert.match(ficha, /puedeEditar\.value && !soloConsultaPorDespacho/)

    const bitacora = leer('../src/components/BitacoraAuditoria.vue')
    assert.match(bitacora, /v-if="!formularioAbierto && !soloLectura"/)
    assert.match(bitacora, /<div v-if="!soloLectura" class="bitacora__acciones">/)
    const chat = leer('../src/components/ChatAuditoria.vue')
    assert.match(chat, /<q-card-section v-if="soloLectura" class="chat-auditoria__redactar">/)
    assert.match(chat, /Solo puedes leer los mensajes/)
  })

  it('«Mi Calendario»: con lectura no crea, edita, borra ni responde; las capas dependen de sus secciones', () => {
    const pagina = leer('../src/pages/JuntasPage.vue')
    assert.match(pagina, NIVEL('calendario'))
    assert.match(pagina, /<AvisoSoloLectura\s+v-if="!puedeEditar"/)
    assert.match(pagina, /v-if="puedeEditar"\s+class="boton-moderno juntas-page__nueva/)
    assert.match(pagina, /<q-page-sticky[^>]*v-show="puedeEditar"/)
    assert.match(
      pagina,
      /const abrirNueva = \(hueco = null\) => \{\s*if \(!puedeEditar\.value\) return/,
    )
    assert.match(pagina, /const abrirEdicion = \(junta\) => \{\s*if \(!puedeEditar\.value\) return/)
    assert.match(
      pagina,
      /session\.rol === 'administrador' && veDespacho\.value\s*\?\s*getCasosImportantesCalendario\(\)\s*:\s*getMisCasos\(\)/,
    )
    assert.match(
      pagina,
      /session\.rol === 'contador' && veAuditorias\.value \? listarAuditorias\(\{ propias: true \}\) : \[\]/,
    )
    const ficha = leer('../src/components/JuntaDetalleDialog.vue')
    assert.match(ficha, /props\.junta\.puede_editar === true && !props\.soloLectura/)
    assert.match(ficha, /v-if="!soloLectura"\s+class="junta-detalle__responder"/)
    assert.match(ficha, /respondePor\.length > 0 && !soloLectura/)
  })

  it('«Directorio»: la pestaña «Usuarios» de Ajustes sigue la sección y «Contador que apoya» es de quien gestiona', () => {
    const ajustes = leer('../src/pages/AjustesPage.vue')
    // La regla vive en pestanasDeAjustes (modulos.js, 75); su prueba de comportamiento está en permisoModificarClientes.test.js.
    assert.match(
      leer('../src/utils/modulos.js'),
      /recepcionista && nivelEn\(sesion, MODULOS\.seguimiento, 'directorio'\) !== 'sin_acceso'/,
    )
    assert.match(ajustes, /veUsuarios = computed\(\(\) => pestanas\.value\.usuarios\)/)
    assert.match(ajustes, /<q-tab v-if="veUsuarios" name="usuarios"/)
    const directorio = leer('../src/pages/CountersDirectoryPage.vue').replace(/\r\n/g, '\n')
    assert.equal((directorio.match(/v-show="puedeGestionarPermisos"/g) ?? []).length, 2)
  })

  it('revision 65d: asignar auditoria exige ser administrador y el formulario recibe el rol real', () => {
    const pagina = leer('../src/pages/AdminDashboardPage.vue')
    assert.match(
      pagina,
      /const puedeAsignarAuditoria = computed\(\s*\(\) =>\s*session\.esAdministrador &&/,
    )
    assert.match(pagina, /:es-admin="session\.esAdministrador"/)
  })

  it('revision 65d: «Mis actividades» solo para quien trabaja casos', () => {
    const pagina = leer('../src/pages/MyCasesPage.vue')
    assert.match(
      pagina,
      /<q-tab\s+v-if="session\.actividadesHabilitadas"[^>]*v-show="session\.trabajaCasos"/,
    )
    assert.match(pagina, /tab !== 'actividades' \|\| session\.trabajaCasos/)
  })

  it('revision 65d: «Mi resumen» escribe solo con edicion en mi_resumen y mi_trabajo, y lo explica', () => {
    const pagina = leer('../src/pages/ContadorDashboardPage.vue')
    assert.match(pagina, NO_EDICION('mi_resumen'))
    assert.match(pagina, /<AvisoSoloLectura[^>]*v-if="soloConsulta"/)
    assert.match(leer('../src/components/MiEquipo.vue'), NO_EDICION('mi_resumen'))
  })

  it('revision 65d: «Mi perfil» no pide casos sin lectura en ninguna seccion que los muestre', () => {
    const pagina = leer('../src/pages/ContadorAuxiliaresPage.vue')
    assert.match(pagina, /const leeCasos = computed/)
    assert.match(pagina, /if \(session\.trabajaCasos && leeCasos\.value\) cases\.cargarCasos\(\)/)
    assert.match(
      pagina,
      /if \(session\.trabajaCasos && leeCasos\.value\) \{\s*cases\.refrescarEnSilencio\(\)/,
    )
  })

  it('revision 65d: la tarjeta del directorio no pinta barra vacia para quien solo consulta', () => {
    const d = leer('../src/pages/CountersDirectoryPage.vue').replace(/\r\n/g, '\n')
    assert.match(d, /\(puedeGestionarPermisos\.value \|\| puedeAgendar\(fila\)\) &&/)
  })

  it('el aviso de solo lectura es un componente compartido, fuera del módulo de documentos', () => {
    const aviso = leer('../src/components/AvisoSoloLectura.vue')
    assert.match(aviso, /<q-banner/)
    assert.match(aviso, /Solo puedes consultar/)
    for (const pagina of ['IndexPage', 'DireccionamientoPage', 'DashboardPage']) {
      assert.match(
        leer(`../src/modulos/documentos/pages/${pagina}.vue`),
        /from '@\/components\/AvisoSoloLectura\.vue'/,
      )
    }
  })
})
