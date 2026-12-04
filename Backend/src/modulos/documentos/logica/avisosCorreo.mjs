// Avisos internos por correo de Recepción de documentos (rebanada 71).
// Funciones puras: arman el contenido; el envío lo hace `utils/correo.js`.
// Las observaciones (de la recepción y de la entrega) nunca van en el correo.

const FECHA = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/;

/**
 * Pasa `AAAA-MM-DD[THH:mm[:ss]]` a `DD-MM-AAAA HH:mm` leyendo el texto, sin `new Date`
 * (un valor de solo día se leería como UTC y desplazaría el día).
 * @param {string|null|undefined} valor
 * @returns {string} Fecha legible o cadena vacía si no hay una válida.
 */
export function formatearFechaLimite(valor) {
  const m = FECHA.exec(String(valor ?? ""));
  if (!m) return "";
  const dia = `${m[3]}-${m[2]}-${m[1]}`;
  return m[4] === undefined ? dia : `${dia} ${m[4]}:${m[5]}`;
}

const capitalizada = (texto) => {
  const t = String(texto ?? "").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/**
 * Aviso al contador cuando llega documentación de su cliente.
 * @param {{folio: string, cliente: string, periodo: string, asunto: string, prioridad: string, fechaLimite?: string|null}} d
 */
export function armarAvisoRecepcion(d) {
  const detalles = [
    { etiqueta: "Folio", valor: d.folio },
    { etiqueta: "Cliente", valor: d.cliente },
    { etiqueta: "Periodo", valor: d.periodo },
    { etiqueta: "Asunto", valor: d.asunto },
    { etiqueta: "Prioridad", valor: capitalizada(d.prioridad) },
  ];
  const limite = formatearFechaLimite(d.fechaLimite);
  if (limite) detalles.push({ etiqueta: "Fecha límite", valor: limite });
  return {
    asunto: `Documentación recibida: ${d.cliente}`,
    texto: `Llegó documentación de tu cliente ${d.cliente}. Está pendiente de entrega en Direccionamiento.`,
    categoria: "Documentos",
    detalles,
    ruta: "/documentos/direccionamiento",
    textoBoton: "Ver en Direccionamiento",
  };
}

/**
 * Aviso al contador cuando le entregan la documentación firmada.
 * @param {{folio: string, cliente: string, periodo: string, entregadoPor: string}} d
 */
export function armarAvisoEntrega(d) {
  return {
    asunto: `Documentación entregada: ${d.cliente}`,
    texto: `Te entregaron la documentación de tu cliente ${d.cliente}, con las firmas de entrega.`,
    categoria: "Documentos",
    detalles: [
      { etiqueta: "Folio", valor: d.folio },
      { etiqueta: "Cliente", valor: d.cliente },
      { etiqueta: "Periodo", valor: d.periodo },
      { etiqueta: "Entregó", valor: d.entregadoPor },
    ],
    ruta: "/documentos/dashboard",
    textoBoton: "Ver en Documentos",
  };
}

/**
 * A quién se avisa: el contador del documento o, si falta, el principal del cliente.
 * Devuelve `null` si no hay ninguno o si es quien hizo la operación.
 * @returns {number|null}
 */
export function destinatarioDelAviso({ contadorId, principalDelCliente, usuarioId }) {
  const destino = contadorId ?? principalDelCliente ?? null;
  if (destino == null || Number(destino) === Number(usuarioId)) return null;
  return Number(destino);
}
