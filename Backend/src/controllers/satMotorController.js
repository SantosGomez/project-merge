const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { buildError } = require('../utils/errorUtils');
const { claveDelEnviador } = require('../config/sat');
const bitacora = require('../utils/bitacoraSeguridad');
const ClienteModel = require('../models/ClienteModel');
const { query } = require('../config/db');
const { tipoDeRfc } = require('../utils/datosCliente');

/**
 * Controlador para administrar y ejecutar el motor local de Python (herramientas/sat) desde la app web.
 * Las credenciales (e.firma y contraseña) pasan directo al Administrador de credenciales de Windows
 * por stdin y nunca se guardan en la base de datos ni en bitácoras.
 */

const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const MAX_SALIDA = 4000;

const estadoEjecucion = {
  enCurso: false,
  iniciadoEn: null,
  terminadoEn: null,
  ultimoCodigo: null,
  ultimoMensaje: null,
  soloRfc: null,
};

function rutasMotor(env = process.env) {
  const raiz = env.SAT_HERRAMIENTAS_DIR
    ? path.resolve(env.SAT_HERRAMIENTAS_DIR)
    : path.resolve(__dirname, '..', '..', '..', 'herramientas', 'sat');
  const pythonWin = path.join(raiz, 'motor', '.venv', 'Scripts', 'python.exe');
  const pythonUnix = path.join(raiz, 'motor', '.venv', 'bin', 'python');
  const python = fs.existsSync(pythonWin) ? pythonWin : fs.existsSync(pythonUnix) ? pythonUnix : null;
  const gestionar = path.join(raiz, 'gestionar_motor.py');
  const satDiario = path.join(raiz, 'motor', 'app', 'sat_diario.py');
  const enviar = path.join(raiz, 'enviar_resultados.py');
  return { raiz, python, gestionar, satDiario, enviar };
}

function disponibilidadMotor() {
  const r = rutasMotor();
  if (!r.python) {
    return {
      disponible: false,
      motivo: 'El entorno de Python del motor no está instalado en este servidor.',
      rutas: r,
    };
  }
  if (!fs.existsSync(r.gestionar) || !fs.existsSync(r.satDiario) || !fs.existsSync(r.enviar)) {
    return {
      disponible: false,
      motivo: 'No se encontraron los scripts del motor SAT en este servidor.',
      rutas: r,
    };
  }
  return { disponible: true, motivo: null, rutas: r };
}

function estadoPublico() {
  const { disponible, motivo } = disponibilidadMotor();
  return {
    disponible,
    motivo,
    enCurso: estadoEjecucion.enCurso,
    iniciadoEn: estadoEjecucion.iniciadoEn,
    terminadoEn: estadoEjecucion.terminadoEn,
    ultimoCodigo: estadoEjecucion.ultimoCodigo,
    ultimoMensaje: estadoEjecucion.ultimoMensaje,
    soloRfc: estadoEjecucion.soloRfc,
  };
}

function ejecutarGestion(accion, carga = null) {
  const { disponible, motivo, rutas } = disponibilidadMotor();
  if (!disponible) {
    return Promise.reject(new Error(motivo));
  }
  return new Promise((resolve, reject) => {
    const hijo = spawn(rutas.python, [rutas.gestionar, accion], {
      cwd: rutas.raiz,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });
    let stdout = '';
    let stderr = '';
    hijo.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    hijo.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    hijo.on('error', reject);
    hijo.on('close', (code) => {
      const linea = stdout.trim().split(/\r?\n/).filter(Boolean).pop() || '';
      try {
        const json = JSON.parse(linea);
        resolve({ code, json, stderr: stderr.slice(-500) });
      } catch {
        reject(new Error(stderr.trim() || stdout.trim() || `El motor terminó con código ${code}`));
      }
    });
    if (carga !== null) {
      hijo.stdin.write(JSON.stringify(carga));
    }
    hijo.stdin.end();
  });
}

function correrScript(python, args, envExtra, cwd, onLinea, alIniciar) {
  return new Promise((resolve) => {
    const hijo = spawn(python, args, {
      cwd,
      windowsHide: true,
      env: { ...process.env, ...envExtra, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });
    if (alIniciar) alIniciar(hijo);
    let salida = '';
    let bufferLinea = '';
    const procesarLineas = (texto) => {
      if (!onLinea) return;
      bufferLinea += texto;
      const partes = bufferLinea.split(/\r?\n/);
      bufferLinea = partes.pop() ?? '';
      for (const linea of partes) {
        const limpia = linea.trim();
        if (limpia) onLinea(limpia);
      }
    };
    const agregar = (chunk) => {
      const texto = chunk.toString('utf8');
      salida = (salida + texto).slice(-MAX_SALIDA);
      procesarLineas(texto);
    };
    hijo.stdout.on('data', agregar);
    hijo.stderr.on('data', agregar);
    hijo.on('error', (err) => resolve({ code: -1, salida: err.message }));
    hijo.on('close', (code) => {
      if (onLinea && bufferLinea.trim()) onLinea(bufferLinea.trim());
      resolve({ code, salida });
    });
  });
}

// Proceso de sat_diario.py de la corrida lanzada desde la web (para poder detenerlo).
let procesoDescarga = null;
let detencionSolicitada = false;

function procesoVivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/**
 * Borra el candado del motor (`corrida_en_curso.json`) solo si el proceso que lo tomó ya no existe.
 * Al terminar el motor a la fuerza no alcanza a soltarlo y bloquearía las corridas durante 60 min.
 */
function soltarCandadoHuerfano(rutaCandado) {
  let datos;
  try {
    datos = JSON.parse(fs.readFileSync(rutaCandado, 'utf8'));
  } catch {
    return false;
  }
  const pid = Number(datos?.pid);
  if (Number.isInteger(pid) && pid > 0 && procesoVivo(pid)) return false;
  try {
    fs.unlinkSync(rutaCandado);
    return true;
  } catch {
    return false;
  }
}

/** Ruta del candado según la carpeta de salida de `motor/app/config.json` (null si no se puede saber). */
function rutaCandadoMotor(rutas) {
  try {
    const config = JSON.parse(fs.readFileSync(path.join(rutas.raiz, 'motor', 'app', 'config.json'), 'utf8'));
    const salida = String(config.carpeta_salida || '').replace(/%([^%]+)%/g, (_, v) => process.env[v] || '');
    return salida ? path.join(salida, '_Sistema', 'Estado', 'corrida_en_curso.json') : null;
  } catch {
    return null;
  }
}

/** Termina el proceso y todos sus hijos (los intentos del motor y su navegador). */
function terminarArbol(hijo) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      hijo.kill('SIGKILL');
      return resolve();
    }
    const taskkill = spawn('taskkill', ['/PID', String(hijo.pid), '/T', '/F'], { windowsHide: true });
    taskkill.on('error', () => resolve());
    taskkill.on('close', () => resolve());
  });
}

/** GET /sat/motor/estado */
async function obtenerEstado(req, res) {
  return res.status(200).json(estadoPublico());
}

/** GET /sat/motor/clientes */
async function listarClientes(req, res) {
  const { disponible, motivo } = disponibilidadMotor();
  if (!disponible) {
    return res.status(200).json({ disponible: false, motivo, clientes: [] });
  }
  const { json } = await ejecutarGestion('listar');
  return res.status(200).json({ disponible: true, motivo: null, clientes: json.clientes || [] });
}

/** POST /sat/motor/clientes */
async function registrarCliente(req, res) {
  const { disponible, motivo } = disponibilidadMotor();
  if (!disponible) {
    return res.status(503).json(buildError('Motor no disponible', 'el registro de e.firma', motivo));
  }
  const { cerBase64, keyBase64, contrasena, nombre, clienteId } = req.body || {};
  if (typeof cerBase64 !== 'string' || !cerBase64.trim()) {
    return res.status(400).json(buildError('Falta el certificado (.cer)', 'el cliente del SAT', 'Selecciona el archivo .cer de la e.firma'));
  }
  if (typeof keyBase64 !== 'string' || !keyBase64.trim()) {
    return res.status(400).json(buildError('Falta la clave privada (.key)', 'el cliente del SAT', 'Selecciona el archivo .key de la e.firma'));
  }
  if (typeof contrasena !== 'string' || !contrasena) {
    return res.status(400).json(buildError('Falta la contraseña', 'el cliente del SAT', 'Escribe la contraseña de la clave privada'));
  }
  let nombreCliente = typeof nombre === 'string' ? nombre.trim().slice(0, 50) : '';
  let clienteElegido = null;
  if (clienteId !== undefined && clienteId !== null && clienteId !== '') {
    const validacion = await ClienteModel.validarClienteElegible(clienteId, req.user);
    if (validacion.error) {
      return res.status(400).json(validacion.error);
    }
    const [filaCliente] = await query('SELECT id, nombre, rfc FROM clientes WHERE id = ?', [validacion.valor]);
    clienteElegido = filaCliente || null;
    if (!nombreCliente && clienteElegido?.nombre) {
      nombreCliente = String(clienteElegido.nombre).trim().slice(0, 50);
    }
  }
  const { json } = await ejecutarGestion('registrar-efirma', {
    cer_b64: cerBase64.trim(),
    key_b64: keyBase64.trim(),
    contrasena,
    nombre: nombreCliente,
  });
  if (!json.ok) {
    return res.status(400).json(buildError('No se pudo registrar la e.firma', 'el cliente del SAT', json.error || 'Verifica los archivos y la contraseña'));
  }
  // Si el cliente del catálogo no tenía RFC guardado, lo completamos con el RFC del certificado; si tenía uno distinto, avisamos.
  if (clienteElegido && json.cliente?.rfc) {
    const rfcCert = String(json.cliente.rfc).trim().toUpperCase();
    const rfcCat = String(clienteElegido.rfc || '').trim().toUpperCase();
    if (!rfcCat) {
      await query('UPDATE clientes SET rfc = ?, tipo_persona = COALESCE(?, tipo_persona) WHERE id = ? AND (rfc IS NULL OR rfc = "")', [rfcCert, tipoDeRfc(rfcCert), clienteElegido.id]);
    }
  }
  bitacora.registrar('sat_motor_cliente_registrado', req, { rfc: json.cliente?.rfc, clienteId: clienteElegido?.id ?? null });
  return res.status(200).json({ cliente: json.cliente });
}

/** PATCH /sat/motor/clientes/:rfc */
async function actualizarCliente(req, res) {
  const { disponible, motivo } = disponibilidadMotor();
  if (!disponible) {
    return res.status(503).json(buildError('Motor no disponible', 'el cliente del SAT', motivo));
  }
  const rfc = String(req.params.rfc || '').trim().toUpperCase();
  if (!RFC.test(rfc)) {
    return res.status(400).json(buildError('El RFC no es válido', 'el cliente del SAT', 'Revisa el RFC indicado'));
  }
  const activo = req.body?.activo;
  if (typeof activo !== 'boolean') {
    return res.status(400).json(buildError('Falta el estado activo', 'el cliente del SAT', 'Indica true o false en activo'));
  }
  const { json } = await ejecutarGestion('alternar', { rfc, activo });
  if (!json.ok) {
    return res.status(404).json(buildError('No se encontró el cliente', 'el cliente del SAT', json.error || 'Regístralo primero'));
  }
  return res.status(200).json({ cliente: json.cliente });
}

/** DELETE /sat/motor/clientes/:rfc */
async function eliminarCliente(req, res) {
  const { disponible, motivo } = disponibilidadMotor();
  if (!disponible) {
    return res.status(503).json(buildError('Motor no disponible', 'el cliente del SAT', motivo));
  }
  const rfc = String(req.params.rfc || '').trim().toUpperCase();
  if (!RFC.test(rfc)) {
    return res.status(400).json(buildError('El RFC no es válido', 'el cliente del SAT', 'Revisa el RFC indicado'));
  }
  const { json } = await ejecutarGestion('eliminar', { rfc });
  if (!json.ok) {
    return res.status(404).json(buildError('No se encontró el cliente', 'el cliente del SAT', json.error || 'Puede que ya se haya eliminado'));
  }
  bitacora.registrar('sat_motor_cliente_eliminado', req, { rfc });
  return res.status(200).json({ ok: true, rfc });
}

/** POST /sat/motor/ejecutar */
async function ejecutarMotor(req, res) {
  const { disponible, motivo, rutas } = disponibilidadMotor();
  if (!disponible) {
    return res.status(503).json(buildError('Motor no disponible', 'la descarga del SAT', motivo));
  }
  const clave = claveDelEnviador();
  if (!clave) {
    return res
      .status(503)
      .json(buildError('Falta SAT_API_KEY en el servidor', 'la descarga del SAT', 'Configura SAT_API_KEY (mínimo 32 caracteres) en Backend/.env'));
  }
  if (estadoEjecucion.enCurso) {
    return res.status(409).json(buildError('Ya hay una descarga en curso', 'la descarga del SAT', 'Espera a que termine la corrida actual'));
  }
  const solo = typeof req.body?.solo === 'string' && req.body.solo.trim() ? req.body.solo.trim().toUpperCase() : null;
  if (solo && !RFC.test(solo)) {
    return res.status(400).json(buildError('El RFC no es válido', 'la descarga del SAT', 'Revisa el RFC indicado'));
  }
  const visible = req.body?.visible === true;

  estadoEjecucion.enCurso = true;
  estadoEjecucion.iniciadoEn = new Date().toISOString();
  estadoEjecucion.terminadoEn = null;
  estadoEjecucion.ultimoCodigo = null;
  estadoEjecucion.ultimoMensaje = solo ? `Descargando ${solo}…` : 'Descargando clientes activos…';
  estadoEjecucion.soloRfc = solo;

  bitacora.registrar('sat_motor_ejecucion_iniciada', req, { solo: solo || 'todos' });

  const argsDescarga = [rutas.satDiario, '--sin-ventana'];
  if (visible) argsDescarga.push('--visible');
  if (solo) argsDescarga.push('--solo', solo, '--sin-segunda-vuelta');

  const puerto = process.env.PORT || '3000';
  const envEnvio = {
    DELGROWFLOW_URL: `http://127.0.0.1:${puerto}`,
    SAT_API_KEY: clave,
  };

  setImmediate(async () => {
    let envioParcial = Promise.resolve();
    const enviarAhora = () => {
      envioParcial = envioParcial
        .then(() => correrScript(rutas.python, [rutas.enviar], envEnvio, rutas.raiz))
        .catch(() => {});
      return envioParcial;
    };

    try {
      const descarga = await correrScript(rutas.python, argsDescarga, {}, rutas.raiz, (linea) => {
        // La consola del motor escribe «HH:MM:SS  mensaje» (sin nivel).
        const msg = linea.replace(/^\d{2}:\d{2}:\d{2}\s+(?:\[\w+\]\s+)?/, '').trim();
        if (msg.startsWith('» ')) {
          estadoEjecucion.ultimoMensaje = `Procesando ${msg.slice(2).trim()}…`;
        } else if (msg.startsWith('Segunda vuelta para ')) {
          estadoEjecucion.ultimoMensaje = msg;
        } else if (msg.startsWith('Guardado en historial:')) {
          enviarAhora();
        }
      }, (hijo) => {
        procesoDescarga = hijo;
      });
      procesoDescarga = null;
      await envioParcial;
      if (detencionSolicitada) {
        // Lo que ya terminó quedó en el historial: se envía para no perderlo.
        await correrScript(rutas.python, [rutas.enviar], envEnvio, rutas.raiz);
        estadoEjecucion.ultimoCodigo = 'detenida';
        estadoEjecucion.ultimoMensaje =
          'Descarga detenida. Los clientes que ya habían terminado se guardaron; el que estaba en curso quedó sin descargar.';
        return;
      }
      if (descarga.code === 2) {
        estadoEjecucion.ultimoCodigo = 2;
        estadoEjecucion.ultimoMensaje = 'No hay clientes activos registrados en el motor.';
        return;
      }
      if (descarga.code === 3) {
        estadoEjecucion.ultimoCodigo = 3;
        estadoEjecucion.ultimoMensaje =
          'Ya hay otra corrida del motor SAT en curso (panel o tarea programada). Espera a que termine antes de iniciar otra.';
        return;
      }
      if (descarga.code !== 0 && descarga.code !== 1) {
        estadoEjecucion.ultimoCodigo = descarga.code;
        estadoEjecucion.ultimoMensaje = `Error al ejecutar la descarga (código ${descarga.code}).`;
        return;
      }
      const envio = await correrScript(rutas.python, [rutas.enviar], envEnvio, rutas.raiz);
      if (envio.code !== 0) {
        const detalleEnvio = envio.salida.trim().split(/\r?\n/).filter(Boolean).pop();
        estadoEjecucion.ultimoCodigo = envio.code;
        estadoEjecucion.ultimoMensaje = detalleEnvio
          ? `Se descargó del SAT, pero falló el envío: ${detalleEnvio}`
          : 'Se descargó del SAT, pero falló el envío de resultados al servidor.';
        return;
      }
      const resumenEnvio = envio.salida.trim().split(/\r?\n/).filter(Boolean).pop() || 'Descarga y envío completados.';
      estadoEjecucion.ultimoCodigo = descarga.code;
      estadoEjecucion.ultimoMensaje =
        descarga.code === 1 ? `${resumenEnvio} (Algunos clientes tuvieron error; revisa la tabla o la bitácora).` : resumenEnvio;
    } catch (err) {
      estadoEjecucion.ultimoCodigo = -1;
      estadoEjecucion.ultimoMensaje = err.message || 'Error inesperado al ejecutar el motor.';
    } finally {
      procesoDescarga = null;
      detencionSolicitada = false;
      estadoEjecucion.enCurso = false;
      estadoEjecucion.terminadoEn = new Date().toISOString();
    }
  });

  return res.status(202).json(estadoPublico());
}

/** POST /sat/motor/detener */
async function detenerMotor(req, res) {
  if (!estadoEjecucion.enCurso || !procesoDescarga) {
    return res
      .status(409)
      .json(buildError('No hay una descarga en curso', 'la descarga del SAT', 'Solo se puede detener una descarga iniciada desde aquí'));
  }
  const hijo = procesoDescarga;
  detencionSolicitada = true;
  estadoEjecucion.ultimoMensaje = 'Deteniendo la descarga…';
  await terminarArbol(hijo);
  const rutaCandado = rutaCandadoMotor(rutasMotor());
  if (rutaCandado) soltarCandadoHuerfano(rutaCandado);
  bitacora.registrar('sat_motor_ejecucion_detenida', req, { solo: estadoEjecucion.soloRfc || 'todos' });
  return res.status(202).json(estadoPublico());
}

module.exports = {
  detenerMotor,
  soltarCandadoHuerfano,
  rutasMotor,
  correrScript,
  obtenerEstado,
  listarClientes,
  registrarCliente,
  actualizarCliente,
  eliminarCliente,
  ejecutarMotor,
};
