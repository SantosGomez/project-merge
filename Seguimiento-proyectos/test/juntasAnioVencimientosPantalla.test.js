// Vista de año y vencimientos de casos en «Juntas» (rebanada 25): verificación estática de la
// pantalla y de los componentes, como las demás pruebas de pantallas.

import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { crearCumplimientosService } from '../src/services/cumplimientosService.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8')

const pagina = leer('../src/pages/JuntasPage.vue')
const calendario = leer('../src/components/CalendarioJuntas.vue')

describe('vista Año', () => {
  it('el selector es Año | Mes | Semana | Día', () => {
    const opciones = pagina.slice(
      pagina.indexOf('const OPCIONES_DE_VISTA'),
      pagina.indexOf(']', pagina.indexOf('const OPCIONES_DE_VISTA')),
    )
    const etiquetas = [...opciones.matchAll(/label: '([^']+)'/g)].map(([, etiqueta]) => etiqueta)
    assert.deepEqual(etiquetas, ['Año', 'Mes', 'Semana', 'Día'])
    assert.match(opciones, /value: 'anio'/)
  })

  it('existe AnioJuntas.vue y la pantalla lo muestra solo en la vista de año', () => {
    assert.ok(existsSync(ruta('../src/components/AnioJuntas.vue')))
    assert.match(pagina, /import AnioJuntas from '\.\.\/components\/AnioJuntas\.vue'/)
    assert.match(pagina, /<AnioJuntas[\s\S]{0,300}@elegir-dia=/)
  })

  it('al elegir un día pasa a la vista Día de esa fecha', () => {
    assert.match(pagina, /irA\('dia', dia\)/)
  })

  it('los días con juntas llevan su cantidad y un nombre accesible, y los meses van de lunes a domingo', () => {
    const anio = leer('../src/components/AnioJuntas.vue')
    assert.match(anio, /textoDiaConJuntas/)
    assert.match(anio, /juntasPorDia/)
    assert.match(anio, /mesesDelAnio/)
    assert.match(anio, /<q-btn/)
    assert.match(anio, /:aria-label=/)
    assert.match(anio, /emit\('elegir-dia'/)
  })

  it('hasta 600 px se ven 1 o 2 meses por fila, sin scroll horizontal', () => {
    const anio = leer('../src/components/AnioJuntas.vue')
    assert.match(anio, /@media \(max-width: 600px\)/)
    assert.match(anio, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/)
    assert.doesNotMatch(anio, /overflow-x:\s*(auto|scroll)/)
  })

  it('no escribe colores sueltos ni lee fechas con new Date(texto)', () => {
    for (const archivo of [
      '../src/components/AnioJuntas.vue',
      '../src/utils/vencimientosEnCalendario.js',
    ]) {
      assert.doesNotMatch(leer(archivo), /#[0-9a-fA-F]{3,8}\b|rgba?\(/, archivo)
      assert.doesNotMatch(leer(archivo), /new Date\(\s*['"`]/, archivo)
    }
  })
})

describe('vencimientos de casos', () => {
  it('la pantalla trae los casos del contador y auxiliar con getMisCasos y los del administrador con getCasosImportantesCalendario', () => {
    assert.match(pagina, /getMisCasos/)
    assert.match(pagina, /getCasosImportantesCalendario/)
    assert.match(pagina, /vencimientosDeCasos\(/)
  })

  it('el interruptor «Mostrar vencimientos de casos» solo lo ven quienes pueden y no en la agenda de otra persona', () => {
    assert.match(pagina, /label="Mostrar vencimientos"/)
    assert.match(pagina, /<q-toggle/)
    assert.match(pagina, /puedeVerVencimientos\(/)
    assert.match(pagina, /leerMostrarVencimientos\(/)
    assert.match(pagina, /guardarMostrarVencimientos\(/)
    assert.match(pagina, /!agendaId\.value/)
  })

  it('si falla la carga avisa «No se pudieron cargar los vencimientos» con «Reintentar» y el calendario sigue', () => {
    assert.match(pagina, /No se pudieron cargar los vencimientos\./)
    assert.match(pagina, /Reintentar/)
    const aviso = pagina.indexOf('No se pudieron cargar los vencimientos.')
    const calendarioEnPagina = pagina.indexOf('<CalendarioJuntas')
    assert.ok(aviso >= 0 && calendarioEnPagina >= 0)
    assert.doesNotMatch(
      pagina.slice(
        pagina.indexOf('<ErrorState'),
        pagina.indexOf('</template>', calendarioEnPagina),
      ),
      /errorVencimientos/,
      'el error de vencimientos no sustituye al calendario',
    )
  })

  it('el clic lleva al destino del rol con router.push', () => {
    assert.match(pagina, /destinoDeVencimiento\(/)
    assert.match(pagina, /router\.push\(/)
  })

  it('el calendario pinta los vencimientos en Mes, Semana y Día con «Vence:», prioridad e «Importante»', () => {
    assert.match(calendario, /vencimientos/)
    assert.match(calendario, /vencimientosDelDia\(/)
    assert.match(calendario, /textoDeVencimiento\(/)
    assert.match(calendario, /marcasDeVencimiento\(/)
    assert.match(calendario, /#head-day-event/)
    assert.match(calendario, /emit\('abrir-vencimiento'/)
    assert.match(calendario, /vencimiento-etiqueta--\$\{/)
  })

  it('los colores del vencimiento salen de la paleta de prioridades', () => {
    assert.match(calendario, /var\(--dg-prioridad-alta-fondo\)/)
    assert.match(calendario, /var\(--dg-prioridad-media-fondo\)/)
    assert.match(calendario, /var\(--dg-prioridad-baja-fondo\)/)
    assert.doesNotMatch(calendario, /#[0-9a-fA-F]{3,8}\b|rgba?\(/)
  })
})

describe('vencimientos de auditorías (rebanada 26)', () => {
  it('solo el contador las pide, con listarAuditorias, y el aviso de error es el mismo', () => {
    assert.match(
      pagina,
      /import \{ listarAuditorias \} from '\.\.\/services\/auditoriaService\.js'/,
    )
    assert.match(pagina, /listarAuditorias\(\{ propias: true \}\)/)
    assert.match(pagina, /vencimientosDeAuditorias\(/)
    assert.match(pagina, /session\.rol === 'contador'/)
  })

  it('la etiqueta de auditoría tiene su propio color de la paleta', () => {
    assert.match(
      calendario,
      /\.vencimiento-etiqueta--auditoria \{[^}]*border-color: var\(--dg-auditoria-borde\);[^}]*background: var\(--dg-auditoria-fondo\);[^}]*color: var\(--dg-auditoria\)/,
    )
    // Sin prioridad debajo, en el Mes su nombre usa también esa línea.
    assert.match(
      calendario,
      /\.vencimiento-etiqueta--mes\.vencimiento-etiqueta--auditoria \.vencimiento-etiqueta__texto \{[^}]*-webkit-line-clamp: 2/,
    )
  })
})

describe('el calendario no muestra tooltips (rebanada 26)', () => {
  const anio = leer('../src/components/AnioJuntas.vue')

  it('ni el calendario ni la vista Año llevan q-tooltip', () => {
    assert.doesNotMatch(calendario, /q-tooltip/)
    assert.doesNotMatch(anio, /q-tooltip/)
  })

  it('se quitó la lógica que solo servía al tooltip, y el aria-label de «Ocupado» se conserva', () => {
    const bloque = leer('../src/components/BloqueJunta.vue')
    assert.doesNotMatch(calendario + bloque, /ayudaDeOcupada|enfocada|encima/)
    assert.match(bloque, /No estás invitado a esta junta/)
    assert.match(bloque, /:aria-label="nombreAccesible"/)
    assert.match(bloque, /tabindex: 0/)
  })
})

describe('juntas sin invitados (rebanada 26)', () => {
  const formulario = leer('../src/components/JuntaFormDialog.vue')

  it('el campo de invitados ya no es obligatorio y explica que la junta bloquea tu horario', () => {
    const campo = formulario.slice(
      formulario.indexOf('for="junta-invitados"'),
      formulario.indexOf(':hint="textoAyudaInvitados"'),
    )
    assert.doesNotMatch(campo, /required-mark|aria-required/)
    assert.match(
      formulario.replace(/\s+/g, ' '),
      /Si no invitas a nadie, la junta solo bloquea tu horario y los demás la verán en tu agenda/,
    )
  })

  it('la ficha dice «Sin invitados» cuando no hay ninguno', () => {
    assert.match(leer('../src/components/JuntaDetalleDialog.vue'), /Sin invitados/)
  })
})

describe('vencimientos de cumplimientos (rebanada 178)', () => {
  it('la etiqueta tiene su propio color, distinto del gris de las ausencias', () => {
    assert.match(
      calendario,
      /\.vencimiento-etiqueta--cumplimiento \{[^}]*color: var\(--dg-acento\)/,
    )
  })

  it('se pinta con fondo suave, sin borde ni píldora, y con su icono también en el Mes', () => {
    assert.match(
      calendario,
      /\.vencimiento-etiqueta--cumplimiento \{[^}]*border-color: transparent;[^}]*background: var\(--dg-fondo-seleccion\)/,
    )
    assert.match(
      calendario,
      /\.vencimiento-etiqueta--cumplimiento \.vencimiento-etiqueta__prioridad \{[^}]*border: 0;[^}]*color: var\(--dg-texto\)/,
    )
    assert.doesNotMatch(calendario, /vencimiento-etiqueta[^{}]*\.q-icon\) \{[^}]*display: none/)
  })

  it('el vencido conserva el color de su tipo y solo «Vencido» va en rojo; en el Mes el nombre se ve completo', () => {
    assert.equal(calendario.match(/'vencimiento-etiqueta--vencido': /g)?.length, 2)
    assert.match(
      calendario,
      /\.vencimiento-etiqueta--vencido \.vencimiento-etiqueta__marca:first-child \{[^}]*color: var\(--dg-error\)/,
    )
    assert.doesNotMatch(calendario, /\.vencimiento-etiqueta--vencido \{/)
    assert.match(
      calendario,
      /\.vencimiento-etiqueta--mes\.vencimiento-etiqueta--cumplimiento \{[^}]*height: auto;[^}]*min-height: 42px/,
    )
    assert.match(
      calendario,
      /\.vencimiento-etiqueta--mes\.vencimiento-etiqueta--cumplimiento \.vencimiento-etiqueta__texto \{[^}]*display: inline;/,
    )
    assert.match(leer('../src/components/CumplimientoClientesDialog.vue'), /'Venció' : 'Vence'/)
  })

  it('los pide por el rango visible y solo a quien ve la sección «Cumplimientos»', () => {
    assert.match(pagina, /nivelEn\(session, 'seguimiento', 'cumplimientos'\) !== 'sin_acceso'/)
    assert.match(
      pagina,
      /obtenerVencimientosDeCumplimientos\(\s*rango\.value\.desde,\s*rango\.value\.hasta,?\s*\)/,
    )
    assert.match(pagina, /vencimientosDeCumplimientos\(/)
  })

  it('el aviso flotante «No tienes juntas» no tapa los vencimientos del periodo', () => {
    assert.match(
      pagina,
      /v-if="juntas\.length === 0 && !errorCarga && !avisoTaparia && !avisoSinJuntasOculto"/,
    )
  })

  it('el aviso «No tienes juntas» se quita con un clic, aunque deje pasar los clics al calendario', () => {
    assert.match(pagina, /aria-label="Quitar este aviso"[^>]*@click="quitarAvisoSinJuntas"/)
    // En la misma línea: debajo del texto, el aviso crecía el doble.
    assert.match(pagina, /inline-actions\s+class="juntas-page__vacio"/)
    assert.match(pagina, /\.juntas-page__vacio-cerrar \{[^}]*pointer-events: auto/)
  })

  it('el mismo aviso cubre su fallo y «Reintentar» vuelve a pedir ambos', () => {
    assert.match(pagina, /errorVencimientos \|\| errorCumplimientos/)
    assert.match(pagina, /@click="reintentarVencimientos\(\)"/)
  })

  it('«Juntar ISR, IVA y retenciones» solo sale cuando los cumplimientos están a la vista (179)', () => {
    assert.match(
      pagina,
      /<q-toggle\s+v-if="cumplimientosActivos && !vencimientosEnMenu"[^>]*label="Juntar ISR, IVA y retenciones"/,
    )
    assert.match(pagina, /\{\s*juntar: juntarDeclaracion\.value,\s*hoy: hoy\.value,?\s*\}/)
  })

  it('en computadora, quien ve cumplimientos tiene los dos interruptores en un menú para no ocupar otro renglón (179)', () => {
    assert.match(
      pagina,
      /const vencimientosEnMenu = computed\(\s*\(\) => vencimientosDisponibles\.value && veCumplimientos\.value && !\$q\.screen\.lt\.sm,?\s*\)/,
    )
    const menu = pagina.slice(
      pagina.indexOf('<q-btn-dropdown'),
      pagina.indexOf('</q-btn-dropdown>'),
    )
    assert.match(menu, /v-if="vencimientosEnMenu"/)
    assert.match(menu, /label="Mostrar vencimientos"/)
    assert.match(menu, /label="Juntar ISR, IVA y retenciones"/)
    assert.match(menu, /:disable="!mostrarVencimientos"/)
    // La ayuda explica solo «Juntar…»: va separada de «Mostrar vencimientos» y ligada a su interruptor.
    assert.match(menu, /<q-separator[\s\S]*label="Juntar ISR, IVA y retenciones"/)
    assert.match(menu, /aria-describedby="ayuda-juntar-declaracion"/)
    assert.match(menu, /id="ayuda-juntar-declaracion"/)
  })

  it('al pulsar un cumplimiento abre la lista de clientes, y de ahí se va a «Cumplimientos» (179)', () => {
    assert.match(pagina, /vencimiento\.tipo === 'cumplimiento'/)
    assert.match(pagina, /<CumplimientoClientesDialog/)
    const dialogo = leer('../src/components/CumplimientoClientesDialog.vue')
    assert.match(dialogo, /v-for="cliente in vencimiento\.clientes"/)
    assert.match(dialogo, /:to="destino"/)
    // Primero la fecha, luego cuántos clientes; los impuestos van en su propia columna.
    assert.ok(dialogo.indexOf('{{ textoVence }}') < dialogo.indexOf('{{ textoPendientes }}'))
    assert.match(dialogo, /v-for="impuesto in impuestosDeCliente\(vencimiento, cliente\)"/)
  })

  it('el servicio manda el rango y rechaza una respuesta con otra forma', async () => {
    const llamadas = []
    let data = { vencimientos: [{ obligacion: 'DIOT' }] }
    const servicio = crearCumplimientosService({
      api: {
        get: async (url, opciones) => {
          llamadas.push([url, opciones.params])
          return { data }
        },
      },
    })
    assert.deepEqual(
      await servicio.obtenerVencimientosDeCumplimientos('2026-11-01', '2026-11-30'),
      data.vencimientos,
    )
    assert.deepEqual(llamadas, [
      ['/cumplimientos/calendario', { desde: '2026-11-01', hasta: '2026-11-30' }],
    ])
    data = {}
    await assert.rejects(servicio.obtenerVencimientosDeCumplimientos('2026-11-01', '2026-11-30'))
  })
})
