const COUNT_SLOT = 2 ** 21;
const INSTANT_SLOT = 2 ** 31;

/**
 * Plie le nombre de lignes et les deux derniers instants en un entier JSON
 * sûr. Le numéro n'a pas d'ordre : l'écran ne fait que le comparer au
 * précédent. Une arrivée change le nombre ; une lecture, la dernière lecture.
 */
export function notificationsVersion(
  count: number,
  lastOccurred: Date | null,
  lastRead: Date | null,
): number {
  const instants = (lastOccurred?.getTime() ?? 0) + (lastRead?.getTime() ?? 0);
  return (instants % INSTANT_SLOT) * COUNT_SLOT + (count % COUNT_SLOT);
}
