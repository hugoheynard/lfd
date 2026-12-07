/** Les deux lignes du nom d'un client : celle qu'on reconnaît, en gras, puis celle qu'on facture. */
export interface ClientNames {
  readonly primaryName: string;
  /** `null` : une seule ligne. */
  readonly secondaryName: string | null;
}

/**
 * L'enseigne en tête, la raison sociale dessous (Hugo, 2026-12-07) : on
 * reconnaît le client à son enseigne, on le facture à sa raison sociale. Sans
 * enseigne, ou quand elle répète la raison sociale, une seule ligne.
 */
export function clientNames(tradeName: string, legalName: string): ClientNames {
  const trade = tradeName.trim();
  if (trade === '' || trade === legalName.trim()) {
    return { primaryName: legalName, secondaryName: null };
  }
  return { primaryName: trade, secondaryName: legalName };
}
