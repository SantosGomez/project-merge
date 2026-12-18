import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  PAUSA_ENTRE_RECARGAS_MS,
  VENTANA_RECARGA_MS,
  accionAlActualizar,
} from '../src/utils/actualizacionApp.js'

describe('accionAlActualizar', () => {
  it('recarga si la versión nueva llega al abrir la app', () => {
    assert.equal(accionAlActualizar({ msDesdeCarga: 3000, msDesdeUltimaRecarga: null }), 'recargar')
    assert.equal(
      accionAlActualizar({ msDesdeCarga: VENTANA_RECARGA_MS, msDesdeUltimaRecarga: null }),
      'recargar',
    )
  })

  it('solo avisa si llega cuando la persona ya lleva rato trabajando', () => {
    assert.equal(
      accionAlActualizar({ msDesdeCarga: VENTANA_RECARGA_MS + 1, msDesdeUltimaRecarga: null }),
      'avisar',
    )
  })

  it('no recarga dos veces seguidas aunque sea al abrir', () => {
    assert.equal(accionAlActualizar({ msDesdeCarga: 2000, msDesdeUltimaRecarga: 5000 }), 'avisar')
    assert.equal(
      accionAlActualizar({ msDesdeCarga: 2000, msDesdeUltimaRecarga: PAUSA_ENTRE_RECARGAS_MS }),
      'recargar',
    )
  })
})
