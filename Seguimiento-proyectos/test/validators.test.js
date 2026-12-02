// Pruebas de las validaciones puras del frontend (RF-03, RF-21, RF-22, RF-23).
// Las tres funciones son síncronas, no tocan el navegador y no mutan sus argumentos.

import test from 'node:test'
import assert from 'node:assert/strict'

import { MAX_CLIENT_LENGTH } from '../src/utils/constants.js'
import {
  validarAltaUsuario,
  validarContrasenaNueva,
  validarRestablecimiento,
  validarCliente,
  validarCredenciales,
  validarFechaInicio,
  validarFechaVencimiento,
  validarPrioridad,
  validarTextoOpcional,
} from '../src/utils/validators.js'

// --- validarCredenciales ---------------------------------------------------

test('validarCredenciales acepta usuario y contraseña completos e ignora los espacios extremos', () => {
  assert.deepEqual(validarCredenciales('admin', 'admin123'), { valido: true, faltantes: [] })
  assert.deepEqual(
    validarCredenciales('  admin  ', '\t admin123 \n'),
    { valido: true, faltantes: [] },
    'los espacios al inicio y al final no cuentan (Definiciones: Credenciales)',
  )
})

test('validarCredenciales señala los dos campos cuando ambos faltan', () => {
  assert.deepEqual(validarCredenciales('', ''), {
    valido: false,
    faltantes: ['username', 'password'],
  })
})

test('validarCredenciales señala solo el campo que falta', () => {
  assert.deepEqual(
    validarCredenciales('admin', ''),
    { valido: false, faltantes: ['password'] },
    'falta únicamente la contraseña (RF-03)',
  )
  assert.deepEqual(
    validarCredenciales('   ', 'admin123'),
    { valido: false, faltantes: ['username'] },
    'falta únicamente el usuario (RF-03)',
  )
})

test('validarCredenciales trata un valor con solo espacios como campo faltante', () => {
  assert.deepEqual(validarCredenciales(' \t ', '\n  '), {
    valido: false,
    faltantes: ['username', 'password'],
  })
})

test('validarCredenciales trata un valor que no es texto como campo faltante', () => {
  assert.deepEqual(validarCredenciales(null, undefined), {
    valido: false,
    faltantes: ['username', 'password'],
  })
})

test('validarCredenciales no compara mayúsculas y minúsculas: solo comprueba que haya datos', () => {
  assert.deepEqual(
    validarCredenciales('ADMIN', 'Admin123'),
    { valido: true, faltantes: [] },
    'la comparación que distingue mayúsculas la hace el backend, no esta validación (RF-04)',
  )
  assert.deepEqual(
    validarCredenciales('admin', 'ADMIN123'),
    { valido: true, faltantes: [] },
    'una contraseña con otras mayúsculas sigue siendo un dato presente (RF-04)',
  )
})

// --- validarCliente -------------------------------------------------------

test('validarCliente acepta un cliente válido e ignora los espacios al inicio y al final', () => {
  assert.deepEqual(validarCliente('Panadería La Espiga'), { valido: true, error: null })
  assert.deepEqual(
    validarCliente('   Distribuidora Ñandú  '),
    { valido: true, error: null },
    'los espacios extremos se ignoran (Definiciones: Cliente)',
  )
})

test('validarCliente exige el cliente cuando llega vacío, nulo o solo con espacios', () => {
  for (const cliente of ['', '   ', '\t \n', null, undefined]) {
    assert.deepEqual(
      validarCliente(cliente),
      { valido: false, error: 'cliente_requerido' },
      `el cliente ${JSON.stringify(cliente)} debe rechazarse por obligatorio (RF-21)`,
    )
  }
})

test('validarCliente acepta 80 caracteres y rechaza 81, con acentos y espacios interiores', () => {
  const conAcentos = `${'á'.repeat(40)}${'ñ'.repeat(40)}`
  const conEspacioInterior = `${'a'.repeat(39)} ${'b'.repeat(40)}`
  const deMas = 'a'.repeat(MAX_CLIENT_LENGTH + 1)

  assert.equal(conAcentos.length, MAX_CLIENT_LENGTH, 'el caso de 80 caracteres está bien armado')
  assert.equal(
    conEspacioInterior.length,
    MAX_CLIENT_LENGTH,
    'el espacio interior cuenta para la longitud',
  )

  assert.deepEqual(
    validarCliente(conAcentos),
    { valido: true, error: null },
    '80 caracteres se aceptan (Definiciones: Cliente)',
  )
  assert.deepEqual(
    validarCliente(conEspacioInterior),
    { valido: true, error: null },
    'los espacios interiores cuentan y 80 caracteres siguen siendo válidos (RF-23)',
  )
  assert.deepEqual(
    validarCliente(deMas),
    { valido: false, error: 'cliente_demasiado_largo' },
    '81 caracteres no se aceptan (RF-23)',
  )
})

test('validarCliente no cuenta los espacios extremos para el límite de 80 caracteres', () => {
  const justos = `   ${'a'.repeat(MAX_CLIENT_LENGTH)}   `
  const deMas = `  ${'a'.repeat(MAX_CLIENT_LENGTH + 1)} `

  assert.deepEqual(
    validarCliente(justos),
    { valido: true, error: null },
    'los espacios extremos no cuentan para el límite (Definiciones: Cliente)',
  )
  assert.deepEqual(
    validarCliente(deMas),
    { valido: false, error: 'cliente_demasiado_largo' },
    'el límite se mide sobre el texto sin espacios extremos (RF-23)',
  )
})

// --- validarPrioridad -----------------------------------------------------

test('validarPrioridad acepta las tres prioridades permitidas', () => {
  for (const prioridad of ['Alta', 'Media', 'Baja']) {
    assert.deepEqual(
      validarPrioridad(prioridad),
      { valido: true, error: null },
      `la prioridad ${prioridad} es válida (Definiciones: Prioridad)`,
    )
  }
})

test('validarPrioridad exige la prioridad cuando llega vacía, nula o solo con espacios', () => {
  for (const prioridad of ['', '   ', null, undefined]) {
    assert.deepEqual(
      validarPrioridad(prioridad),
      { valido: false, error: 'prioridad_requerida' },
      `la prioridad ${JSON.stringify(prioridad)} debe rechazarse por obligatoria (RF-22)`,
    )
  }
})

test('validarPrioridad rechaza valores fuera de la lista y las minúsculas', () => {
  for (const prioridad of ['Urgente', 'Altaa', 'alta', 'media', 'baja', 'ALTA']) {
    assert.deepEqual(
      validarPrioridad(prioridad),
      { valido: false, error: 'prioridad_invalida' },
      `la prioridad ${JSON.stringify(prioridad)} no es una de Alta, Media o Baja (RF-22)`,
    )
  }
})

// --- validarAltaUsuario (historia 9a, con nombre y correo) ----------------

const ALTA = {
  nombre: 'Ana Karen Ramírez',
  correo: 'kramirez@delgrow.mx',
  password: 'rojo azul uno',
  rol: 'contador',
}
const validarAlta = (cambios = {}) => {
  const datos = { ...ALTA, ...cambios }
  return validarAltaUsuario(datos.nombre, datos.correo, datos.password, datos.rol)
}

test('validarAltaUsuario acepta nombre, correo, contraseña de 8 y un rol válido', () => {
  const resultado = validarAlta()
  assert.equal(resultado.valido, true)
  assert.deepEqual(resultado.errores, { nombre: null, correo: null, password: null, rol: null })
})

test('validarAltaUsuario exige nombre y correo, sin contar espacios', () => {
  assert.equal(validarAlta({ nombre: '   ' }).errores.nombre, 'nombre_requerido')
  assert.equal(validarAlta({ correo: '' }).errores.correo, 'correo_requerido')
  assert.equal(validarAlta({ correo: '   ' }).valido, false)
})

test('validarAltaUsuario pide un correo con forma de correo', () => {
  for (const correo of ['kramirez', 'kramirez@delgrow', 'k ramirez@delgrow.mx', '@delgrow.mx']) {
    assert.equal(
      validarAlta({ correo }).errores.correo,
      'correo_invalido',
      `«${correo}» no es un correo`,
    )
  }
  assert.equal(
    validarAlta({ correo: '  KRamirez@DelGrow.MX  ' }).errores.correo,
    null,
    'mayúsculas y espacios no importan',
  )
})

test('validarAltaUsuario admite hasta 150 caracteres en nombre y correo', () => {
  const correoDe = (largo) => 'a'.repeat(largo - '@delgrow.mx'.length) + '@delgrow.mx'
  assert.equal(validarAlta({ nombre: 'N'.repeat(150) }).errores.nombre, null)
  assert.equal(validarAlta({ nombre: 'N'.repeat(151) }).errores.nombre, 'nombre_demasiado_largo')
  assert.equal(validarAlta({ correo: correoDe(150) }).errores.correo, null)
  assert.equal(validarAlta({ correo: correoDe(151) }).errores.correo, 'correo_demasiado_largo')
})

test('validarAltaUsuario exige una contraseña de al menos 12 caracteres sin contar espacios', () => {
  assert.equal(validarAlta({ password: '' }).errores.password, 'password_requerida')
  assert.equal(validarAlta({ password: '12345678901' }).errores.password, 'password_corta')
  // El login recorta la contraseña: los espacios extremos no cuentan para el mínimo.
  assert.equal(validarAlta({ password: ' 12345678901 ' }).errores.password, 'password_corta')
})

test('validarAltaUsuario exige elegir uno de los tres roles', () => {
  for (const rol of ['administrador', 'contador', 'usuarios_de_sistema']) {
    assert.equal(validarAlta({ rol }).errores.rol, null, `«${rol}» es un rol válido`)
  }
  for (const rol of [null, undefined, '', 'Administrador', 'invitado']) {
    assert.equal(validarAlta({ rol }).errores.rol, 'rol_requerido', `«${rol}» no es un rol válido`)
  }
})

// --- validarContrasenaNueva (contraseña propia tras el primer login) -------

test('validarContrasenaNueva acepta 12 o más caracteres confirmados, sin contar espacios extremos', () => {
  assert.deepEqual(validarContrasenaNueva(' MiClave2Larga ', 'MiClave2Larga'), {
    valido: true,
    errores: { nueva: null, confirmacion: null },
  })
})

test('validarContrasenaNueva pide la nueva con 12 o más y la confirmación igual', () => {
  assert.deepEqual(validarContrasenaNueva('', ''), {
    valido: false,
    errores: { nueva: 'password_requerida', confirmacion: 'confirmacion_requerida' },
  })
  assert.deepEqual(validarContrasenaNueva('Corta1', 'Corta1'), {
    valido: false,
    errores: { nueva: 'password_corta', confirmacion: null },
  })
  assert.deepEqual(validarContrasenaNueva('MiClave2Larga', 'MiClave3Larga'), {
    valido: false,
    errores: { nueva: null, confirmacion: 'confirmacion_distinta' },
  })
})

test('validarContrasenaNueva avisa que no coinciden aunque la nueva todavía sea corta', () => {
  assert.deepEqual(validarContrasenaNueva('Corta1', 'Corta2'), {
    valido: false,
    errores: { nueva: 'password_corta', confirmacion: 'confirmacion_distinta' },
  })
})

// --- validarRestablecimiento (historia 9b) ---------------------------------

test('validarRestablecimiento acepta un correo con forma de correo y una contraseña de 12, sin contar espacios', () => {
  assert.deepEqual(validarRestablecimiento('  KRamirez@DelGrow.MX  ', ' 123456789012 '), {
    valido: true,
    errores: { correo: null, password: null },
  })
})

test('validarRestablecimiento rechaza correo vacío o sin forma de correo y contraseña vacía o de menos de 12', () => {
  assert.deepEqual(validarRestablecimiento('   ', ''), {
    valido: false,
    errores: { correo: 'correo_requerido', password: 'password_requerida' },
  })
  assert.deepEqual(validarRestablecimiento('kramirez@delgrow', ' 12345678901 '), {
    valido: false,
    errores: { correo: 'correo_invalido', password: 'password_corta' },
  })
})

// --- validarFechaInicio (fecha de inicio del caso) -------------------------

test('validarFechaInicio acepta una fecha real DD-MM-AAAA y la fecha vacía', () => {
  assert.deepEqual(validarFechaInicio('31-12-2026'), { valido: true, error: null })
  assert.deepEqual(validarFechaInicio('05-01-2027'), { valido: true, error: null })
  assert.deepEqual(validarFechaInicio(''), { valido: true, error: null }, 'es opcional')
  assert.deepEqual(validarFechaInicio(undefined), { valido: true, error: null })
})

test('validarFechaInicio distingue el formato inválido de una fecha que no existe', () => {
  assert.deepEqual(validarFechaInicio('31/12/2026'), {
    valido: false,
    error: 'fecha_formato_invalido',
  })
  assert.deepEqual(validarFechaInicio('2026-12-31'), {
    valido: false,
    error: 'fecha_formato_invalido',
  })
  assert.deepEqual(validarFechaInicio('31-02-2026'), { valido: false, error: 'fecha_invalida' })
  assert.deepEqual(validarFechaInicio('32-01-2026'), { valido: false, error: 'fecha_invalida' })
})

// --- validarTextoOpcional (descripción y observaciones) -----------------------

test('validarTextoOpcional trata ausente, vacío y solo espacios como válido (se guarda null)', () => {
  for (const valor of [null, undefined, '', '   ']) {
    assert.deepEqual(
      validarTextoOpcional(valor, 'descripcion', 10),
      { valido: true, error: null },
      `${JSON.stringify(valor)} debe ser válido porque es opcional`,
    )
  }
})

test('validarTextoOpcional acepta texto dentro del máximo y recorta los extremos', () => {
  assert.deepEqual(validarTextoOpcional('  hola  ', 'descripcion', 10), {
    valido: true,
    error: null,
  })
  assert.deepEqual(validarTextoOpcional('1234567890', 'descripcion', 10), {
    valido: true,
    error: null,
  })
})

test('validarTextoOpcional rechaza texto que supera el máximo (mide el texto recortado)', () => {
  assert.deepEqual(
    validarTextoOpcional(' 12345678901 ', 'descripcion', 10),
    { valido: false, error: 'descripcion_demasiado_largo' },
    '11 caracteres (sin contar los extremos) superan el máximo de 10',
  )
})

test('validarTextoOpcional rechaza valores que no son texto', () => {
  for (const valor of [42, true, {}, [], () => {}]) {
    assert.deepEqual(
      validarTextoOpcional(valor, 'observaciones', 10),
      { valido: false, error: 'observaciones_tipo_invalido' },
      `${typeof valor} no es texto`,
    )
  }
})

// --- validarFechaVencimiento (la captura el contador) ---------------------------

test('validarFechaVencimiento acepta una fecha real igual o posterior al inicio', () => {
  assert.deepEqual(validarFechaVencimiento('15-01-2027', '01-12-2026', '2026-10-28'), {
    valido: true,
    error: null,
  })
  assert.deepEqual(
    validarFechaVencimiento('01-12-2026', '01-12-2026', '2026-10-28'),
    { valido: true, error: null },
    'el mismo día vale',
  )
  assert.deepEqual(
    validarFechaVencimiento(' 15-01-2027 ', '', '2026-10-28'),
    { valido: true, error: null },
    'sin inicio se compara con hoy',
  )
})

test('validarFechaVencimiento es obligatoria y distingue formato, fecha imposible y orden', () => {
  assert.deepEqual(validarFechaVencimiento('', '01-12-2026', '2026-10-28'), {
    valido: false,
    error: 'vencimiento_requerido',
  })
  assert.deepEqual(validarFechaVencimiento(undefined, '', '2026-10-28'), {
    valido: false,
    error: 'vencimiento_requerido',
  })
  assert.deepEqual(validarFechaVencimiento('2027-01-15', '', '2026-10-28'), {
    valido: false,
    error: 'fecha_formato_invalido',
  })
  assert.deepEqual(validarFechaVencimiento('30-02-2027', '', '2026-10-28'), {
    valido: false,
    error: 'fecha_invalida',
  })
  assert.deepEqual(validarFechaVencimiento('30-11-2026', '01-12-2026', '2026-10-28'), {
    valido: false,
    error: 'vencimiento_antes_del_inicio',
  })
  assert.deepEqual(validarFechaVencimiento('27-10-2026', '', '2026-10-28'), {
    valido: false,
    error: 'vencimiento_antes_del_inicio',
  })
})
