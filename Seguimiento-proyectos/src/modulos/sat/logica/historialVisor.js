/**
 * Deja una revisión por día: la primera que obtuvo el documento. Las demás corridas del día no lo vuelven a
 * descargar y guardan el mismo archivo, así que repetirlas no aporta nada.
 * @param {Array<Object>} historial - Revisiones de un cliente; se conserva su orden.
 * @param {'tieneConstancia'|'tieneOpinion'} claveTiene - Documento que se consulta.
 */
export const primerIntentoDelDia = (historial, claveTiene) => {
  const momento = (rev) => new Date(String(rev.fechaRevision ?? '').replace(' ', 'T'))
  // Una fecha ilegible no se puede agrupar: se deja ver.
  const diaDe = (rev) => {
    const fecha = momento(rev)
    return Number.isNaN(fecha.getTime()) ? rev : fecha.toDateString()
  }
  const conDocumento = historial.filter((rev) => rev[claveTiene])
  const primeros = new Map()
  for (const rev of conDocumento) {
    const previa = primeros.get(diaDe(rev))
    if (!previa || momento(rev) < momento(previa)) primeros.set(diaDe(rev), rev)
  }
  return conDocumento.filter((rev) => primeros.get(diaDe(rev)) === rev)
}
