// Novedades del sistema: lo que cambió en cada versión, para el popup que sale al entrar.
// Es la única fuente: para anunciar una versión nueva se agrega un bloque ARRIBA de NOVEDADES.
// Cada novedad dice a qué módulo pertenece y, si aplica, a qué sección: la persona solo ve las
// de los módulos y secciones a los que tiene acceso (mismo nivel que usa el menú).
// Funciones puras, sin Vue; el backend solo guarda qué versión vio cada persona.

import { tieneNivel } from './permisos.js'

/** Orden y nombre visible de los grupos del popup (también los usa el correo de novedades). */
export const GRUPOS = [
  { modulo: 'general', etiqueta: 'Para todos' },
  { modulo: 'seguimiento', etiqueta: 'Seguimiento contable' },
  { modulo: 'documentos', etiqueta: 'Recepción de documentos' },
  { modulo: 'sat', etiqueta: 'Monitoreo SAT' },
  { modulo: 'rh', etiqueta: 'Solicitud de Permisos' },
]

/**
 * Versiones del sistema, de la más nueva a la más vieja.
 * `modulo`: 'general' (todos), 'seguimiento', 'documentos', 'sat' o 'rh'. `seccion` (opcional): sección del módulo
 * (ver permisosCatalogo.js), o lista de secciones; si va, se necesita al menos nivel de lectura en una de ellas.
 * `imagenes` (opcional): capturas que solo usa el correo de novedades (Backend/src/utils/enviarNovedades.js); son archivos de
 * Backend/src/assets/novedades/<versión>/. El popup las ignora.
 */
export const NOVEDADES = [
  {
    version: '2.7.0',
    fecha: '2026-12-31',
    titulo: 'Seguridad social en un solo lugar',
    items: [
      {
        modulo: 'sat',
        seccion: 'repse',
        titulo: 'Nueva vista «Seguridad social»',
        descripcion:
          'Consulta en una tabla el REPSE y la opinión de cumplimiento del IMSS, con aviso de cuándo renovar. Salen los clientes con «Sí» en la pestaña «Portales» de su ficha.',
      },
      {
        modulo: 'sat',
        seccion: 'monitoreo',
        titulo: 'e.firma por vencer, en tres colores',
        descripcion:
          'Verde de 90 a 61 días antes, amarillo de 60 a 31 y rojo desde 30. La opinión 32-D también distingue «Sin obligaciones» y «No inscrito».',
      },
      {
        modulo: 'seguimiento',
        seccion: 'mi_trabajo',
        titulo: 'Busca en «Mis casos»',
        descripcion:
          'Escribe el nombre del cliente y elige el plazo: vencidos o próximos a vencer.',
      },
      {
        modulo: 'seguimiento',
        seccion: ['cartera_clientes', 'clientes_ajustes'],
        titulo: 'e.firma y accesos en la ficha del cliente',
        descripcion:
          'Con permiso para registrar e.firmas, en «Portales» guardas la del SAT, los accesos de Infonavit y la e.firma del IDSE. Se cifran y nadie puede volver a ver las contraseñas.',
      },
      {
        modulo: 'seguimiento',
        seccion: 'clientes_ajustes',
        titulo: 'Filtros en la lista de clientes',
        descripcion:
          'En Ajustes, filtra por contador, estado, datos faltantes, tipo de persona o grupo.',
      },
      {
        modulo: 'documentos',
        seccion: 'recepcion',
        titulo: 'Ve todo lo que falta al registrar',
        descripcion: '«Nueva recepción» marca a la vez los datos y las firmas pendientes.',
      },
      {
        modulo: 'documentos',
        seccion: 'direccionamiento',
        titulo: 'Lo más atrasado, primero',
        descripcion: 'Direccionamiento dice hace cuántos días venció cada documento.',
      },
      {
        modulo: 'documentos',
        seccion: 'clientes',
        titulo: 'Filtra clientes por semáforo',
        descripcion: 'Elige rojo, ámbar, verde o neutro junto al periodo.',
      },
      {
        modulo: 'rh',
        seccion: 'aprobaciones',
        titulo: 'Filtros en Aprobaciones',
        descripcion: 'Busca solicitudes por persona, tipo o mes.',
      },
    ],
  },
  {
    version: '2.6.2',
    fecha: '2026-12-29',
    titulo: 'Retenciones por separado',
    items: [
      {
        modulo: 'seguimiento',
        seccion: 'cumplimientos',
        titulo: 'Cada retención, en su columna',
        descripcion:
          'Desde el periodo de diciembre, las retenciones van por separado: IVA, sueldos, asimilables, servicios profesionales y arrendamientos. No se agregan solas: elige las de cada cliente en sus «Obligaciones».',
      },
      {
        modulo: 'sat',
        seccion: 'monitoreo',
        titulo: 'El contador ve los clientes de su equipo',
        descripcion:
          'En la tabla del contador también salen los clientes asignados a sus auxiliares, con sus PDF y su historial.',
      },
    ],
  },
  {
    version: '2.6.1',
    fecha: '2026-12-29',
    titulo: 'Filtra tu calendario',
    items: [
      {
        modulo: 'seguimiento',
        seccion: 'calendario',
        titulo: 'Filtros en «Mi Calendario»',
        descripcion:
          'Con el botón «Filtros» eliges qué ver, por ejemplo solo tus juntas, o solo lo de un cliente. Reemplaza a «Mostrar vencimientos».',
      },
      {
        modulo: 'seguimiento',
        seccion: 'cumplimientos',
        titulo: 'ISR, IVA y retenciones, siempre juntos',
        descripcion:
          'En tu calendario salen como «Declaración mensual», sin encender nada. Tócala para ver qué le falta a cada cliente.',
      },
      {
        modulo: 'sat',
        seccion: 'monitoreo',
        titulo: 'Encuentra más rápido a un cliente',
        descripcion:
          'Toca una tarjeta del resumen para ver solo esos clientes, o usa «Filtros» por opinión 32-D, e.firma, estatus o régimen. La última opinión conocida se conserva aunque falle la descarga siguiente.',
      },
    ],
  },
  {
    version: '2.6.0',
    fecha: '2026-12-28',
    titulo: 'Tu calendario, más claro',
    items: [
      {
        modulo: 'seguimiento',
        seccion: 'mi_resumen',
        titulo: 'Tu calendario en «Mi resumen»',
        descripcion:
          'Ve el mes con un punto en los días en que algo vence o tienes juntas. Toca un día para ver qué tienes y ábrelo en «Mi Calendario».',
      },
      {
        modulo: 'seguimiento',
        seccion: ['mi_resumen', 'resumen_equipo'],
        titulo: 'Distingue lo que vence',
        descripcion:
          'En «Mi Calendario», los casos llevan el color de su prioridad, las auditorías van en morado y los cumplimientos en azul. Cada uno tiene su icono y dice qué es.',
      },
      {
        modulo: 'seguimiento',
        seccion: 'cumplimientos',
        titulo: 'De qué clientes es cada vencimiento',
        descripcion:
          'Toca un cumplimiento en «Mi Calendario» y verás la lista de clientes que lo tienen pendiente. De ahí puedes abrir Cumplimientos en ese mes.',
      },
      {
        modulo: 'seguimiento',
        seccion: 'cumplimientos',
        titulo: 'ISR, IVA y retenciones juntos',
        descripcion:
          'En «Mi Calendario» y en «Mi resumen» salen en un solo aviso, «Declaración mensual». Tócalo en «Mi Calendario» para ver qué le falta a cada cliente.',
      },
      {
        modulo: 'seguimiento',
        seccion: ['cartera_clientes', 'clientes_ajustes'],
        titulo: 'Responsable del contacto',
        descripcion:
          'Al guardar una empresa con correo o teléfono, escribe el nombre de quien los atiende. Al editar un cliente también se pide si es persona física o moral.',
      },
    ],
  },
  {
    version: '2.5.1',
    fecha: '2026-12-24',
    titulo: 'Tus cumplimientos en «Mi Calendario»',
    items: [
      {
        modulo: 'seguimiento',
        seccion: 'cumplimientos',
        titulo: 'Fechas límite en tu calendario',
        descripcion:
          'En Mes, Semana y Día ves qué obligaciones de tus clientes están pendientes y cuándo vencen, también en los meses que vienen. Toca una para abrir Cumplimientos en ese mes. Si no quieres verlas, ocúltalas en «Filtros».',
      },
    ],
  },
  {
    version: '2.5.0',
    fecha: '2026-12-24',
    titulo: 'Descargas del SAT y clientes más completos',
    items: [
      {
        modulo: 'sat',
        seccion: 'monitoreo',
        titulo: 'Descargar del SAT ahora',
        descripcion:
          'Si puedes editar Monitoreo SAT, pide la descarga sin esperar al horario. La PC del despacho la recoge en unos 5 minutos, de lunes a viernes de 7:00 a 19:00.',
      },
      {
        modulo: 'sat',
        seccion: 'efirma',
        titulo: 'La e.firma se descarga sola',
        descripcion:
          'Al quedar «Registrada», su constancia y su opinión 32-D se descargan sin que hagas nada más.',
      },
      {
        modulo: 'seguimiento',
        seccion: ['cartera_clientes', 'clientes_ajustes'],
        titulo: 'Formulario de clientes por secciones',
        descripcion:
          'Los datos van más ordenados, indicas si es persona física o moral y la clave de carpeta se asigna sola.',
      },
      {
        modulo: 'seguimiento',
        seccion: 'cumplimientos',
        titulo: 'Clientes anuales',
        descripcion:
          'Indica el día y el mes de entrega de un cliente anual; en Cumplimientos sale solo en ese mes.',
      },
      {
        modulo: 'seguimiento',
        seccion: 'cumplimientos',
        titulo: 'Varios correos y WhatsApp por cliente',
        descripcion:
          'Con «Notificar» puedes avisar a varios contactos. WhatsApp abre el mensaje escrito para que tú lo envíes.',
      },
    ],
  },
  {
    version: '2.4.1',
    fecha: '2026-12-24',
    titulo: 'Novedades para Recursos Humanos',
    items: [
      {
        modulo: 'rh',
        seccion: 'vacaciones_ajustes',
        titulo: 'Importar kardex',
        descripcion:
          'En Ajustes de vacaciones → Personas, sube el kardex de CONTPAQi en PDF o Excel. Se llenan la fecha de ingreso y las vacaciones tomadas; las revisas antes de guardar.',
      },
      {
        modulo: 'rh',
        seccion: 'aprobaciones',
        titulo: 'Confirmar horas repuestas',
        descripcion:
          'Un administrador puede dar permiso a otra persona, por ejemplo recepción, para que confirme quién ya repuso sus horas.',
      },
    ],
  },
  {
    version: '2.4.0',
    fecha: '2026-12-23',
    titulo: 'Solicitud de Permisos y Cumplimientos más completos',
    items: [
      {
        modulo: 'general',
        titulo: 'La campana te lleva al lugar',
        descripcion:
          'Toca un aviso de una solicitud o del chat de una auditoría y se abre su pantalla.',
      },
      {
        modulo: 'seguimiento',
        titulo: 'Ausencias en «Mi Calendario»',
        descripcion:
          'Las vacaciones, permisos e incapacidades aprobados aparecen en el calendario. Según tus permisos, ves el detalle o solo «Ausente».',
      },
      {
        modulo: 'seguimiento',
        seccion: 'cumplimientos',
        titulo: 'Cumplimientos por secciones',
        descripcion:
          'Las obligaciones están separadas en Parte fiscal, Seguro social, Transporte y Otros. La pantalla abre en el mes anterior, que es el que se entrega ahora.',
      },
      {
        modulo: 'seguimiento',
        seccion: 'cumplimientos',
        titulo: 'Fechas límite según el RFC',
        descripcion:
          'ISR, IVA, retenciones y DIOT ya suman los días hábiles que le tocan a cada cliente. Si es empresa dictaminada, márcalo en sus datos y no se suman.',
      },
      {
        modulo: 'seguimiento',
        seccion: 'cumplimientos',
        titulo: 'Empresas de transporte',
        descripcion:
          'Marca al cliente como «Empresa de transporte» y se le agregan los estímulos, cada mes, y los avisos, una vez al año.',
      },
      {
        modulo: 'seguimiento',
        seccion: 'cumplimientos',
        titulo: 'Notificar al cliente',
        descripcion:
          'Con «Notificar» le envías por correo lo que tiene pendiente o la confirmación de que está al corriente. Puedes editar el texto antes de enviarlo. El cliente debe tener un correo registrado.',
      },
      {
        modulo: 'seguimiento',
        seccion: ['resumen_equipo', 'resumen_despacho'],
        titulo: 'Resumen del despacho',
        descripcion:
          'Así se llama ahora «Resumen del equipo». Su nueva pestaña «Cumplimientos» muestra el avance de cada persona y los clientes sin asignar.',
      },
      {
        modulo: 'rh',
        seccion: 'mis_solicitudes',
        titulo: 'Pide permisos y vacaciones',
        descripcion:
          'En «Mis solicitudes» pides un permiso por día o por horas, o tus vacaciones, y ves en qué paso va. Primero autoriza tu encargado y después aprueba Recursos Humanos.',
      },
      {
        modulo: 'rh',
        seccion: 'mis_solicitudes',
        titulo: 'Pase de salida',
        descripcion: 'Con «Ver pase» descargas el PDF para imprimirlo y firmarlo en papel.',
      },
      {
        modulo: 'rh',
        seccion: 'mis_solicitudes',
        titulo: 'Tus vacaciones',
        descripcion:
          'Consulta tus días disponibles, cuándo vencen y tu kardex, que también puedes descargar en PDF. Si algo no coincide, avisa a Recursos Humanos.',
      },
      {
        modulo: 'rh',
        seccion: 'mis_solicitudes',
        titulo: 'Si tienes gente a cargo',
        descripcion:
          'En «Por autorizar» autorizas o rechazas sus solicitudes y confirmas si repusieron las horas.',
      },
      {
        modulo: 'rh',
        seccion: 'aprobaciones',
        titulo: 'Para Recursos Humanos',
        descripcion:
          'Aprueba solicitudes, registra incapacidades y administra áreas, encargados, fechas de ingreso y vacaciones anteriores.',
      },
    ],
  },
  {
    version: '2.3.1',
    fecha: '2026-12-18',
    titulo: 'E.firma de clientes sin RFC capturado',
    items: [
      {
        modulo: 'sat',
        seccion: 'efirma',
        titulo: 'Clientes sin RFC en el catálogo',
        descripcion:
          'Si al registrar una e.firma no encontramos al cliente por su RFC, te pedimos elegirlo de tu cartera y guardamos en él el RFC del certificado. No tienes que volver a escribir la contraseña, y la próxima vez el cliente se reconoce solo.',
      },
    ],
  },
  {
    version: '2.3.0',
    fecha: '2026-12-18',
    titulo: 'Registra la e.firma de tus clientes desde Monitoreo SAT',
    items: [
      {
        modulo: 'sat',
        seccion: 'efirma',
        titulo: 'Registrar e.firma',
        descripcion:
          'En Monitoreo SAT, con «Registrar e.firma» subes el .cer, el .key y la contraseña de un cliente de tu cartera. Se cifran en tu navegador y el equipo que descarga del SAT los registra en unos minutos; en «Mis solicitudes de e.firma» ves si quedó registrada o qué falló. Desde el día siguiente, el cliente aparece en la revisión diaria.',
      },
    ],
  },
  {
    version: '2.2.1',
    fecha: '2026-12-18',
    titulo: 'Monitoreo SAT y menú más cómodo en celular',
    items: [
      {
        modulo: 'general',
        titulo: 'Menú más cómodo en celular',
        descripcion:
          'En el celular, las pantallas que más usas están en una barra abajo y el resto en «Más». El menú de la izquierda ahora sirve para cambiar de módulo.',
      },
      {
        modulo: 'seguimiento',
        titulo: '«Ver agenda de» ordenado por rol',
        descripcion:
          'En «Mi Calendario», la lista «Ver agenda de» agrupa a las personas por rol, con los administradores primero.',
      },
      {
        modulo: 'documentos',
        seccion: 'recepcion',
        titulo: 'Borradores de la recepción',
        descripcion:
          'En «Nueva recepción» puedes guardar un borrador del cliente o grupo (sin firmas ni archivos) y retomarlo después con «Traer borrador». Se borra solo al registrar la recepción.',
      },
      {
        modulo: 'documentos',
        seccion: 'borradores',
        titulo: 'Preparar recepciones',
        descripcion:
          'Tienes «Borradores» en el menú: llena los datos de la recepción de un cliente y recepción los encuentra listos al elegirlo.',
      },
      {
        modulo: 'sat',
        seccion: 'monitoreo',
        titulo: 'Nuevo módulo Monitoreo SAT',
        descripcion:
          'Revisa por cliente la constancia de situación fiscal y la opinión de cumplimiento 32-D. Avisa si la opinión es negativa o si la e.firma vence en 30 días o menos, y guarda los PDF de cada revisión para consultarlos en el visor.',
      },
    ],
  },
  {
    version: '2.1.0',
    fecha: '2026-12-16',
    titulo: 'Avisos de novedades y mejoras en Clientes',
    items: [
      {
        modulo: 'general',
        titulo: 'Aviso de novedades',
        descripcion:
          'Cuando haya una versión nueva verás un aviso como este con lo que cambió en los módulos que usas. Puedes volver a leerlo desde «Mi perfil».',
        imagenes: ['popup-escritorio.png', 'popup-celular.png'],
      },
      {
        modulo: 'seguimiento',
        seccion: 'proyectos',
        titulo: 'Proyectos especiales',
        descripcion:
          'Lleva el catálogo de proyectos especiales, registra las horas de cada proyecto y consulta el informe de gerencia.',
        imagenes: ['proyectos-especiales.png'],
      },
      {
        modulo: 'documentos',
        seccion: 'clientes',
        titulo: 'Tabla de Clientes más cómoda',
        descripcion:
          'La tabla de Clientes ya no se sale de la pantalla en tableta y en celular, y los botones de Direccionamiento tienen más aire.',
      },
    ],
  },
]

/** Versión más reciente del sistema (la del primer bloque de NOVEDADES). */
export const VERSION_ACTUAL = NOVEDADES[0].version

/**
 * Compara dos versiones 'X.Y.Z' número por número.
 * @param {string} a
 * @param {string} b
 * @returns {number} Positivo si a es más nueva, negativo si es más vieja, 0 si son iguales.
 */
export const compararVersiones = (a, b) => {
  const pa = String(a).split('.').map(Number)
  const pb = String(b).split('.').map(Number)
  for (let i = 0; i < 3; i += 1) {
    const diferencia = (pa[i] || 0) - (pb[i] || 0)
    if (diferencia !== 0) return diferencia
  }
  return 0
}

/** ¿Esta novedad le toca a la persona? Módulo y, si lo declara, al menos lectura en la sección. */
const leToca = (sesion, item) => {
  if (item.modulo === 'general') return true
  if (!(sesion?.modulos ?? []).some((m) => m.modulo === item.modulo)) return false
  return item.seccion
    ? [item.seccion].flat().some((s) => tieneNivel(sesion, item.modulo, s, 'lectura'))
    : true
}

/**
 * Novedades que debe ver la persona: las versiones posteriores a la última que vio (sin historial,
 * solo la más reciente que tenga algo para ella), con las novedades de sus módulos y secciones, agrupadas por módulo.
 * Una versión sin nada visible para ella se omite.
 * @param {{ modulos?: Array, permisos?: Object }|null} sesion - store de sesión.
 * @param {string|null} ultimaVista - última versión que vio, o null si ninguna.
 * @param {Array} [lista] - catálogo (inyectable en pruebas).
 * @returns {Array<{ version: string, fecha: string, titulo: string,
 *   grupos: Array<{ modulo: string, etiqueta: string, items: Array }> }>}
 */
export const novedadesParaMostrar = (sesion, ultimaVista, lista = NOVEDADES) => {
  const pendientes = ultimaVista
    ? lista.filter((v) => compararVersiones(v.version, ultimaVista) > 0)
    : lista

  const visibles = pendientes
    .map((v) => ({
      version: v.version,
      fecha: v.fecha,
      titulo: v.titulo,
      grupos: GRUPOS.map((g) => ({
        ...g,
        items: v.items.filter((item) => item.modulo === g.modulo && leToca(sesion, item)),
      })).filter((g) => g.items.length > 0),
    }))
    .filter((v) => v.grupos.length > 0)
  return ultimaVista ? visibles : visibles.slice(0, 1)
}
