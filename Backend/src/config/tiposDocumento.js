/**
 * Catálogo de tipos de documento de Recepción de documentos (rebanada 96).
 * Sale de los formatos reales de «Recepción de papelería» y «Entrega de papelería» del despacho.
 */
const TIPOS_DOCUMENTO = Object.freeze([
  {
    nombre: "Estado de cuenta bancario",
    descripcion: "Por banco y cuenta (pesos o dólares)",
  },
  {
    nombre: "Facturas de ingresos (emitidas)",
    descripcion: "CFDI emitidos y relación de facturas cobradas",
  },
  {
    nombre: "Facturas de egresos / gastos (recibidas)",
    descripcion: "CFDI recibidos y comprobantes de gasto",
  },
  {
    nombre: "Facturas canceladas y acuses",
    descripcion: "Facturas canceladas y sus acuses de cancelación",
  },
  { nombre: "Póliza de ingresos", descripcion: "Con su comprobante bancario" },
  { nombre: "Póliza de egresos", descripcion: "Con su comprobante" },
  { nombre: "Póliza de diario", descripcion: "Pólizas de diario del periodo" },
  {
    nombre: "Póliza de cheque y transferencia",
    descripcion: "Con copia del cheque o comprobante de transferencia",
  },
  {
    nombre: "Conciliación bancaria",
    descripcion: "Conciliación de bancos del periodo",
  },
  {
    nombre: "Movimientos de ingresos y egresos",
    descripcion: "Reportes o relaciones de movimientos",
  },
  {
    nombre: "Comprobante de pago o depósito",
    descripcion:
      "Fichas de depósito y comprobantes de pago de impuestos o multas",
  },
  {
    nombre: "Nómina, IMSS e Infonavit",
    descripcion:
      "SIPARE, ISRTPS, cédulas, prima de riesgo, movimientos afiliatorios y tarjeta patronal",
  },
  {
    nombre: "Declaraciones y acuses",
    descripcion: "Declaraciones, acuses, DIOT y líneas de captura",
  },
  {
    nombre: "Requerimientos y citatorios",
    descripcion:
      "Citatorios, oficios, buzón tributario y obligaciones omitidas",
  },
  {
    nombre: "Acta, poder y documentos legales",
    descripcion:
      "Actas, poderes, INE, constancia de situación fiscal, CURP, comprobante de domicilio y contratos",
  },
  {
    nombre: "Trámites ante autoridad",
    descripcion:
      "Altas patronales, cuenta estatal, cambios de domicilio y formatos de uso múltiple",
  },
  {
    nombre: "Papeles de trabajo y respaldos",
    descripcion:
      "Papeles de trabajo, archivo permanente, USB o respaldo de CONTPAQi",
  },
  {
    nombre: "Pedimentos (aduanal)",
    descripcion: "Pedimentos y documentos de comercio exterior",
  },
  { nombre: "Cobranza", descripcion: "Documentos de cobranza" },
  {
    nombre: "Otro",
    descripcion: "Lo que no encaja en los demás tipos; el asunto aclara qué es",
  },
]);

/**
 * Tipos de la maqueta original y el tipo del catálogo al que pasan sus documentos y requeridos
 * antes de quitarlos. «Opinión de Cumplimiento» y «Firma Electrónica» no tienen equivalente
 * claro: van a «Otro».
 */
const TIPOS_DOCUMENTO_ANTERIORES = Object.freeze({
  "Constancia de Situación Fiscal": "Acta, poder y documentos legales",
  "Opinión de Cumplimiento": "Otro",
  "Declaración Mensual": "Declaraciones y acuses",
  "Firma Electrónica (FIEL)": "Otro",
  "Comprobante de Pago": "Comprobante de pago o depósito",
});

module.exports = { TIPOS_DOCUMENTO, TIPOS_DOCUMENTO_ANTERIORES };
