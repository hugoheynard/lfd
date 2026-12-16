/** Ce que toute lecture porte : l'identifiant tiré au poste, et le code lu. */
interface Reading {
  readonly scanId: string;
  readonly code: string;
}

/**
 * Les lectures d'un lot, codes sans leurs blancs ; un identifiant répété ne
 * compte qu'une fois (`plan-stock.md`, § 6). La même règle pour toute session
 * de comptage : une réception, un prélèvement, une arrivée.
 */
export function distinctReadings<T extends Reading>(readings: readonly T[]): readonly T[] {
  const byId = new Map<string, T>();
  for (const reading of readings) {
    if (!byId.has(reading.scanId)) {
      byId.set(reading.scanId, { ...reading, code: reading.code.trim() });
    }
  }
  return [...byId.values()];
}
