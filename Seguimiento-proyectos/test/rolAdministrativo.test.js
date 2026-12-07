// Rol administrativo (rebanada 66a, 2026-12-02): personal administrativo de Seguimiento.
// Por ahora solo entra a «Mi Calendario» (más «Mi perfil» y el cierre de sesión). Se da de alta desde Ajustes → Usuarios.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { PROFILES, RUTA_PRINCIPAL_POR_ROL } from '../src/utils/constants.js'
import { formatearRol } from '../src/utils/formateadores.js'
import { decidirAcceso } from '../src/utils/accessRules.js'
import { validarAltaUsuario } from '../src/utils/validators.js'
import {
  SECCIONES_SEGUIMIENTO,
  opcionesSeguimiento,
  rutaPrincipalSeguimiento,
} from '../src/utils/modulos.js'
import { nivelPorOmision } from '../src/utils/permisosCatalogo.js'
import { puedeAgendarDesdeDirectorio } from '../src/utils/juntas.js'

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')

// `meta.perfil` de una ruta por su nombre, leído del router (importarlo arrastra los .vue).
const router = leer('../src/router/index.js')
const perfilDeRuta = (nombre) => {
  const bloque = router.slice(router.indexOf(`name: '${nombre}'`))
  const perfil = bloque.match(/perfil: (\[[^\]]*\]|PROFILES\.\w+|Object\.values\(PROFILES\))/)[1]
  if (perfil.startsWith('Object.values')) return Object.values(PROFILES)
  return [...perfil.matchAll(/PROFILES\.(\w+)/g)].map(([, clave]) => PROFILES[clave])
}
const accesoDelAdministrativo = (nombre) =>
  decidirAcceso({
    ruta: { requiereSesion: true, perfil: perfilDeRuta(nombre) },
    sesion: { autenticado: true, rol: 'administrativo' },
  }).accion

const sesionAdministrativo = {
  rol: 'administrativo',
  permisos: {
    seguimiento: Object.fromEntries(
      SECCIONES_SEGUIMIENTO.map(({ seccion }) => [
        seccion,
        nivelPorOmision('seguimiento', 'administrativo', seccion),
      ]),
    ),
  },
}

describe('rol administrativo: datos y reglas', () => {
  it('existe como perfil, se muestra como «Administrativo» y su pantalla principal es «Mi Calendario»', () => {
    assert.equal(PROFILES.administrativo, 'administrativo')
    assert.equal(formatearRol('administrativo'), 'Administrativo')
    assert.equal(RUTA_PRINCIPAL_POR_ROL.administrativo, '/juntas')
    assert.equal(rutaPrincipalSeguimiento(sesionAdministrativo), '/juntas')
  })

  it('el alta de usuario acepta el rol administrativo', () => {
    const { valido, errores } = validarAltaUsuario(
      'Ana Administrativa',
      'ana@delgrow.mx',
      'Segura1234Larga',
      'administrativo',
    )
    assert.equal(errores.rol, null)
    assert.equal(valido, true)
  })

  it('entra a «Mi Calendario» y a «Mi perfil», y a ninguna otra pantalla con perfil', () => {
    assert.equal(accesoDelAdministrativo('juntas'), 'permitir')
    assert.equal(accesoDelAdministrativo('mi-perfil'), 'permitir')
    for (const nombre of [
      'admin-dashboard',
      'admin-directorio',
      'ajustes',
      'auditorias',
      'auditoria-ficha',
      'contador-casos',
      'contador-dashboard',
    ]) {
      assert.equal(accesoDelAdministrativo(nombre), 'denegar', nombre)
    }
  })

  it('en el menú de Seguimiento solo tiene «Mi Calendario» y «Honorarios» (66c)', () => {
    assert.deepEqual(
      opcionesSeguimiento(sesionAdministrativo).map((o) => o.ruta),
      ['juntas', 'honorarios'],
    )
  })

  it('no agenda desde el directorio (no es secretaria ni administrador)', () => {
    assert.equal(
      puedeAgendarDesdeDirectorio('administrativo', { id: 2, rolClave: 'contador' }, 1),
      false,
    )
    assert.equal(
      puedeAgendarDesdeDirectorio('administrador', { id: 2, rolClave: 'administrativo' }, 1),
      true,
    )
  })
})

describe('rol administrativo: pantallas', () => {
  const layout = leer('../src/layouts/MaquetaLayout.vue')
  const directorio = leer('../src/pages/CountersDirectoryPage.vue')
  const sesion = leer('../src/stores/session.js')

  it('la sesión lo reconoce, le da perfil y campana de avisos (invitaciones) y no «Mis casos»', () => {
    assert.match(sesion, /esAdministrativo: \(state\) => state\.rol === 'administrativo'/)
    assert.match(
      sesion,
      /veCampana: \(state\) =>\s+\[[^\]]*'administrativo'[^\]]*\]\.includes\(\s*state\.rol/,
    )
    assert.match(sesion, /tienePerfil: \(state\) =>\s+\[[^\]]*'administrativo'[^\]]*\]\.includes\(/)
    assert.doesNotMatch(sesion, /trabajaCasos: [^\n]*administrativo/)
  })

  it('el menú lateral tiene solo «Mi Calendario» y «Honorarios» para el administrativo', () => {
    const inicio = layout.indexOf('<template v-if="session.esAdministrativo">')
    assert.ok(inicio >= 0, 'falta la sección del administrativo')
    const seccion = layout.slice(inicio, layout.indexOf('</template>', inicio))
    assert.match(seccion, /name: 'juntas'/)
    assert.match(seccion, /Mi Calendario/)
    assert.match(seccion, /name: 'honorarios'/)
    assert.doesNotMatch(seccion, /admin-directorio|contador-casos|auditorias/)
  })

  it('el dock del administrativo solo lleva «Mi Calendario» y «Honorarios»', () => {
    const inicio = layout.indexOf('if (session.esAdministrativo)')
    assert.ok(inicio >= 0, 'falta el bloque del dock')
    const bloque = layout.slice(inicio, layout.indexOf('}', inicio))
    assert.match(bloque, /lista\.push\(calendario, honorarios\)/)
  })

  it('el alta explica qué hace el rol administrativo', () => {
    assert.match(leer('../src/components/NewUserDialog.vue'), /Administrativo\s+usa Mi Calendario/)
  })

  it('el filtro «Rol» del directorio ofrece «Administrativo»', () => {
    assert.match(directorio, /PROFILES\.recepcionista,\s+PROFILES\.administrativo/)
  })
})
