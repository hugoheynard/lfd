/**
 * La liste après avoir déplacé l'élément `from` en `to` ; `null` si le geste
 * ne déplace rien (même place, hors bornes). La liste rendue est une
 * permutation exacte de l'entrée : c'est ce que le domaine exige d'un ordre.
 */
export function reordered<T>(items: readonly T[], from: number, to: number): readonly T[] | null {
  const moved = items[from];
  if (moved === undefined || from === to || to < 0 || to >= items.length) {
    return null;
  }
  const next = items.filter((_, index) => index !== from);
  next.splice(to, 0, moved);
  return next;
}
