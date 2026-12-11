/**
 * **Les sociétés à interroger cette nuit** : `size` au plus, en tournant d'une
 * nuit à l'autre.
 *
 * La rotation compte : un SIRET que l'annuaire ne connaît pas reste dans la
 * liste pour toujours. Reprendre chaque nuit les premiers laisserait ces
 * introuvables occuper toutes les places, et les suivants ne seraient jamais
 * essayés.
 */
export function nightlyNafBatch(
  ids: readonly string[],
  night: number,
  size: number,
): readonly string[] {
  if (ids.length <= size) {
    return ids;
  }
  const start = (night * size) % ids.length;
  return [...ids.slice(start), ...ids.slice(0, start)].slice(0, size);
}
