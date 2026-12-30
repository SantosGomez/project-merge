// Rebanada 192: hallazgos menores de la revisión de interfaz.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { ultimosPeriodos } from '../src/modulos/documentos/composables/fechas.js'

const leer = (ruta) => readFileSync(new URL(`../src/${ruta}`, import.meta.url), 'utf8')
const DOC = 'modulos/documentos/'
const VISTAS = ['pages', 'components'].flatMap((carpeta) =>
  readdirSync(new URL(`../src/${DOC}${carpeta}`, import.meta.url))
    .filter((archivo) => archivo.endsWith('.vue'))
    .map((archivo) => `${DOC}${carpeta}/${archivo}`),
)

describe('Rebanada 192: revisión de interfaz, hallazgos menores', () => {
  it('Acceso denegado: a un administrador o a sistemas no les dice que pidan permiso a sí mismos', () => {
    const vista = leer('components/AccessDenied.vue')
    assert.match(vista, /sesion\.esAdministrador \|\| sesion\.esUsuarioSistema/)
    assert.match(
      vista,
      /<template v-if="gestionaPermisos">\s*Nadie puede cambiar sus propios permisos/,
    )
  })

  it('Resumen de documentos: «Vencidos» dice que incluye los completados sin entregar', () => {
    const vista = leer(`${DOC}pages/ResumenPage.vue`)
    assert.match(
      vista,
      /titulo: 'Vencidos',[\s\S]{0,80}pie: 'en trámite o completados sin entregar'/,
    )
  })

  it('Documentos usa «Delgrow», nunca «DCA» (salvo el prefijo de los folios)', () => {
    for (const ruta of VISTAS) {
      assert.doesNotMatch(leer(ruta), /\b(Grupo|Recepción|clientes) DCA\b/, ruta)
    }
  })

  it('Los meses llevan mayúscula solo al inicio: «Diciembre de 2026»', () => {
    assert.equal(ultimosPeriodos(new Date(2026, 11, 29), 1)[0].label, 'Diciembre de 2026')
    for (const ruta of VISTAS) assert.doesNotMatch(leer(ruta), /text-capitalize/, ruta)
  })

  it('Ningún icono blanco sobre amarillo en las tarjetas de Documentos', () => {
    assert.doesNotMatch(
      leer(`${DOC}pages/DireccionamientoPage.vue`),
      /color="warning" text-color="white"/,
    )
    for (const pagina of ['DashboardPage', 'ResumenPage']) {
      assert.match(
        leer(`${DOC}pages/${pagina}.vue`),
        /:text-color="tarjeta\.colorIcono === 'warning' \? 'primary' : 'white'"/,
      )
    }
  })

  it('Usuarios: el correo va bajo el nombre en todos los anchos, sin columna propia', () => {
    const vista = leer('pages/CountersDirectoryPage.vue')
    assert.doesNotMatch(vista, /name: 'correo'/)
    assert.match(vista, /<div class="text-dg-texto-tenue">\{\{ props\.row\.correo \}\}<\/div>/)
  })
})
