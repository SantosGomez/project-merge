// Rebanada 81: pendientes pequeños de Clientes, expediente y «Permisos» (comprobaciones de texto y lógica).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { notaDeSeccion } from '../src/utils/permisosUsuario.js'

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

describe('A. «Vincular clientes» muestra el error dentro del diálogo', () => {
  const fuente = leer('../src/components/VincularClientesDialog.vue')
  const vincular = fuente.slice(
    fuente.indexOf('const vincular = async'),
    fuente.indexOf('</script>'),
  )

  it('hay un aviso role="alert" con el mensaje del backend o el texto de respaldo', () => {
    assert.match(fuente, /v-if="errorVincular"[^>]*role="alert"/)
    assert.match(
      fuente,
      /No se pudieron vincular los clientes\. Revisa tu conexión y vuelve a intentarlo\./,
    )
  })

  it('ya no usa $q.notify para el fallo', () => {
    assert.doesNotMatch(vincular, /\$q\.notify/)
  })

  it('el aviso se limpia al vincular, al cambiar la selección y al reabrir', () => {
    const alAbrir = fuente.slice(fuente.indexOf('const alAbrir'), fuente.indexOf('const vincular'))
    const alternar = fuente.slice(fuente.indexOf('const alternar'), fuente.indexOf('// Relee'))
    assert.match(alAbrir, /errorVincular\.value = ''/)
    assert.match(alternar, /errorVincular\.value = ''/)
    assert.match(vincular, /errorVincular\.value = ''/)
  })
})

describe('B. «Quitar de mi cartera» con bandera de reentrada', () => {
  const fuente = leer('../src/pages/ContadorAuxiliaresPage.vue')
  const funcion = fuente.slice(
    fuente.indexOf('async function confirmarQuitarDeCartera'),
    fuente.indexOf('onMounted('),
  )

  it('no abre otra confirmación mientras hay una o una petición en curso', () => {
    assert.match(funcion, /if \(quitandoClienteId\.value !== null \|\| confirmandoQuitar\) return/)
  })

  it('un doble clic en el «Quitar» de la confirmación manda una sola petición', () => {
    assert.match(
      funcion,
      /\.onOk\(async \(\) => \{[\s\S]*?if \(quitandoClienteId\.value !== null\) return\s*quitandoClienteId\.value = cliente\.id/,
    )
  })

  it('libera las banderas en finally y al cancelar la confirmación', () => {
    assert.match(funcion, /finally \{[\s\S]*?quitandoClienteId\.value = null/)
    assert.match(funcion, /\.onDismiss\(/)
    assert.match(funcion, /confirmandoQuitar = false/)
  })

  it('el botón «Quitar» del cliente en curso muestra loading y se bloquea', () => {
    assert.match(fuente, /:loading="quitandoClienteId === cliente\.id"/)
    assert.match(fuente, /:disable="quitandoClienteId !== null"/)
  })
})

describe('C. Expediente del cliente', () => {
  const fuente = leer('../src/modulos/documentos/components/ExpedienteClienteDialog.vue')

  it('una recepción sin fecha muestra «Sin fecha de recepción» y no «Recibido el Sin fecha»', () => {
    assert.match(fuente, /fechaTexto: r\.fechaRecepcion\s*\?/)
    assert.match(fuente, /: 'Sin fecha de recepción'/)
    assert.doesNotMatch(fuente, /Recibido el \{\{/)
  })

  it('la «X» de cerrar no es dense (mide 44 px con control-touch)', () => {
    const boton = fuente.slice(fuente.indexOf('<q-btn'), fuente.indexOf('</q-btn>'))
    assert.match(boton, /control-touch/)
    assert.doesNotMatch(boton, /\sdense\s/)
  })

  it('no usa grey de Quasar', () => {
    assert.doesNotMatch(fuente, /grey-\d/)
  })

  it('el badge «Inactivo» usa un color de la paleta', () => {
    assert.match(fuente, /'positive' : 'dg-texto-tenue'/)
  })

  it('la cabecera ya no menciona «Editar» y dice que se corrige en Ajustes', () => {
    assert.doesNotMatch(fuente, /usa «Editar»/)
    assert.match(
      fuente.replace(/\s+/g, ' '),
      /Datos del cliente y sus recepciones más recientes\. Es solo de consulta: los datos se corrigen en Ajustes\./,
    )
  })
})

describe('D. Nota de «Permisos» cuando el rol ya da el nivel', () => {
  it('administrador y sistemas en «Modificar clientes»: el rol ya da «Puede editar»', () => {
    for (const rol of ['administrador', 'usuarios_de_sistema']) {
      assert.equal(
        notaDeSeccion('seguimiento', rol, 'clientes_ajustes'),
        'Su rol ya le da «Puede editar» en esta sección; no se cambia aquí.',
        rol,
      )
    }
  })

  it('con nivel por omisión «Sin acceso» queda la nota de quién puede tenerla', () => {
    assert.equal(
      notaDeSeccion('seguimiento', 'recepcionista', 'auditorias'),
      'Esta sección solo la pueden tener administradores y contadores.',
    )
  })

  it('un contador en «Modificar clientes» no lleva nota', () => {
    assert.equal(notaDeSeccion('seguimiento', 'contador', 'clientes_ajustes'), '')
  })
})
