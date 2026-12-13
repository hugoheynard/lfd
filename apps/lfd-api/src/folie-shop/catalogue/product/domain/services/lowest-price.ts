/** Un changement de prix d'une déclinaison, tel que l'historique le garde (§ 5.10). */
export interface PriceChange {
  readonly variantId: string;
  /** L'instant du `Clock` du geste. */
  readonly at: Date;
  /** `null` : le premier prix posé. */
  readonly fromCents: number | null;
  readonly toCents: number;
}

/** La fenêtre du prix de référence : 30 jours glissants (`plan-catalogue.md`, § 5.10). */
export const REFERENCE_PRICE_WINDOW_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * **Le prix de référence** d'une déclinaison à un instant : le plus bas
 * pratiqué pendant les `days` jours qui précèdent (directive Omnibus,
 * § 5.10 ; la règle exacte et ses exceptions sont à faire confirmer avant le
 * premier prix barré).
 *
 * La fenêtre est `[instant − days, instant]`, en millisecondes exactes (des
 * instants, donc aucun changement d'heure). Compte :
 *
 * - le prix **en vigueur au début** de la fenêtre — celui du dernier
 *   changement à ou avant ce début ; un changement pile au début remplace
 *   donc l'ancien prix, qui n'a pas été pratiqué dans la fenêtre ;
 * - chaque prix posé **dans** la fenêtre, jusqu'à l'instant compris.
 *
 * Sans aucun changement dans la fenêtre, c'est le prix courant. Les
 * changements postérieurs à `instant` sont ignorés : la lecture vaut pour
 * n'importe quel instant passé.
 *
 * @param history les changements d'UNE déclinaison, dans n'importe quel ordre.
 * @returns `null` si aucun prix n'était posé pendant la fenêtre.
 */
export function lowestPriceOver(
  history: readonly PriceChange[],
  instant: Date,
  days: number = REFERENCE_PRICE_WINDOW_DAYS,
): number | null {
  const end = instant.getTime();
  const start = end - days * DAY_MS;
  const ordered = [...history]
    .filter((change) => change.at.getTime() <= end)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const before = ordered.filter((change) => change.at.getTime() <= start);
  const inWindow = ordered.filter((change) => change.at.getTime() > start);
  const practiced = inWindow.map((change) => change.toCents);
  const atStart = before.at(-1);
  if (atStart !== undefined) {
    practiced.push(atStart.toCents);
  }
  return practiced.length === 0 ? null : Math.min(...practiced);
}
