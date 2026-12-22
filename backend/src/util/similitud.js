// Similitud entre textos con el mismo cálculo de difflib.SequenceMatcher.ratio() de Python:
// 2 * (caracteres en bloques comunes) / (largo de ambos). Lo usa el escaneo para sugerir
// proveedor y producto, así que los umbrales de antes siguen valiendo.

/** Subcadena común más larga de a[alo:ahi] y b[blo:bhi]. Empates: la primera en `a`, luego en `b`. */
function masLargo(a, alo, ahi, b, blo, bhi) {
  let mejorI = alo;
  let mejorJ = blo;
  let mejorTamano = 0;
  let largos = new Map();
  for (let i = alo; i < ahi; i++) {
    const nuevos = new Map();
    for (let j = blo; j < bhi; j++) {
      if (a[i] !== b[j]) continue;
      const k = (largos.get(j - 1) ?? 0) + 1;
      nuevos.set(j, k);
      if (k > mejorTamano) {
        mejorI = i - k + 1;
        mejorJ = j - k + 1;
        mejorTamano = k;
      }
    }
    largos = nuevos;
  }
  return [mejorI, mejorJ, mejorTamano];
}

/** Suma de los tamaños de todos los bloques coincidentes (recursión igual que difflib). */
function caracteresCoincidentes(a, b) {
  let total = 0;
  const pendientes = [[0, a.length, 0, b.length]];
  while (pendientes.length) {
    const [alo, ahi, blo, bhi] = pendientes.pop();
    const [i, j, k] = masLargo(a, alo, ahi, b, blo, bhi);
    if (k === 0) continue;
    total += k;
    if (alo < i && blo < j) pendientes.push([alo, i, blo, j]);
    if (i + k < ahi && j + k < bhi) pendientes.push([i + k, ahi, j + k, bhi]);
  }
  return total;
}

export function razonSimilitud(a, b) {
  const total = a.length + b.length;
  if (total === 0) return 1;
  return (2 * caracteresCoincidentes(a, b)) / total;
}
