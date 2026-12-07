/**
 * Ce que le constat fait de la tournée d'une commande :
 * - `close` — partie : l'arrêt se clôt sur l'issue du constat ;
 * - `remove` — jamais partie, d'un jour passé : elle ne partira plus, l'arrêt
 *   est retiré et ses bacs déchargés ;
 * - `leave` — du jour ou à venir, pas partie : elle peut encore partir, et le
 *   bac est peut-être dans le camion ; seule la répartition la range.
 */
export type ObservedRoundDisposition = "close" | "remove" | "leave";

/**
 * **La règle du constat sur une tournée**, partagée par le guichet qui
 * l'applique et par la lecture qui l'annonce à l'aperçu : les deux disent la
 * même chose. `today` : le jour de Paris au moment du geste, lu par
 * l'appelant à l'horloge ; `AAAA-MM-JJ`, l'ordre des chaînes est celui des jours.
 */
export function observedRoundDispositionOf(
  departed: boolean,
  serviceDay: string,
  today: string,
): ObservedRoundDisposition {
  if (departed) {
    return "close";
  }
  return serviceDay < today ? "remove" : "leave";
}
