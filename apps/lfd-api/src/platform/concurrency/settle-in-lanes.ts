/**
 * **Plusieurs gestes indépendants, au plus `lanes` à la fois**, rendus dans
 * l'ordre reçu.
 *
 * Une erreur arrête la prise de nouveaux gestes, mais on ATTEND ceux qui sont
 * en vol avant de la relancer : sans cela, l'appelant répondrait pendant que
 * des écritures se terminent dans son dos.
 */
export async function settleInLanes<T, R>(
  items: readonly T[],
  lanes: number,
  work: (item: T) => Promise<R>,
): Promise<readonly R[]> {
  const results = new Map<number, R>();
  const failures: unknown[] = [];
  const queue = items.entries();

  const lane = async (): Promise<void> => {
    for (const [index, item] of queue) {
      try {
        results.set(index, await work(item));
      } catch (error: unknown) {
        failures.push(error);
      }
      if (failures.length > 0) {
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(lanes, items.length) }, lane));
  if (failures.length > 0) {
    throw failures[0];
  }
  return [...results.entries()].sort(([left], [right]) => left - right).map(([, result]) => result);
}
