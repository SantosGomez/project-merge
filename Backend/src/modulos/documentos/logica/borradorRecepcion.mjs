// Borrador de la recepción: guarda lo capturado en el formulario, ligado a un
// cliente o a un grupo, para retomarlo después.
//
// ⚠️ Nunca guarda firmas ni archivos: solo los campos de la lista blanca de abajo.

const PRIORIDADES = new Set(["BAJA", "MEDIA", "ALTA", "URGENTE"]);
const MODOS_GRUPO = new Set(["EMPRESAS", "GRUPO"]);
const entero = (v) => Number.isInteger(v) && v > 0;
const texto = (v, max) => (typeof v === "string" ? v.slice(0, max) : undefined);

/**
 * Identificador del borrador dentro de una cuenta: un grupo gana sobre su empresa principal.
 *
 * @param {{ clienteId?: unknown, grupoId?: unknown }} destino
 * @returns {string | null} `g<id>`, `c<id>` o `null` si no hay cliente ni grupo.
 */
export const claveDeBorrador = ({ clienteId, grupoId } = {}) => {
  if (entero(grupoId)) return `g${grupoId}`;
  if (entero(clienteId)) return `c${clienteId}`;
  return null;
};

/**
 * Deja solo los campos permitidos del formulario y con el tipo correcto; lo demás
 * (firmas, archivos, campos desconocidos o mal formados) se descarta.
 *
 * @param {unknown} datos - Lo que mandó el formulario.
 * @returns {Record<string, unknown>}
 */
export const normalizarDatosBorrador = (datos) => {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return {};
  const limpio = {};
  const poner = (campo, valor) => {
    if (valor !== undefined) limpio[campo] = valor;
  };

  poner("empresaDca", texto(datos.empresaDca, 255));
  poner("asunto", texto(datos.asunto, 255));
  poner("departamento", texto(datos.departamento, 255));
  if (Array.isArray(datos.tiposDocumento)) {
    const tipos = datos.tiposDocumento
      .filter((t) => typeof t === "string" && t.trim())
      .map((t) => t.slice(0, 255));
    poner("tiposDocumento", [...new Set(tipos)]);
  }
  if (typeof datos.periodo === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(datos.periodo)) {
    poner("periodo", datos.periodo);
  }
  if (PRIORIDADES.has(datos.prioridad)) poner("prioridad", datos.prioridad);
  if (entero(datos.contadorAsignado)) poner("contadorAsignado", datos.contadorAsignado);
  poner("viaEntrega", texto(datos.viaEntrega, 50));
  if (Number.isInteger(datos.numCarpetas) && datos.numCarpetas >= 0) {
    poner("numCarpetas", datos.numCarpetas);
  }
  if (typeof datos.notificarCorreo === "boolean") poner("notificarCorreo", datos.notificarCorreo);
  poner("observaciones", texto(datos.observaciones, 2000));
  // Empresa principal (o único cliente): con un grupo, el folio único va a su nombre.
  if (entero(datos.cliente)) poner("cliente", datos.cliente);
  if (MODOS_GRUPO.has(datos.modoGrupo)) poner("modoGrupo", datos.modoGrupo);
  if (Array.isArray(datos.clientesGrupo)) {
    poner("clientesGrupo", [...new Set(datos.clientesGrupo.filter(entero))]);
  }
  return limpio;
};
