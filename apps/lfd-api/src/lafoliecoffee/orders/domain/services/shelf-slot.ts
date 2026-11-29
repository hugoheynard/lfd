import type { FulfillmentWindow } from "@lfd/contracts";

import { ShelfSlotPastError } from "../errors/shelf-circuit-errors.js";
import { COUNTER_ENTRY, type OrderEntryOrigin } from "../value-objects/order-supply.js";

/**
 * **Le créneau d'un retrait sur stock est-il encore devant nous ?** — sa FIN
 * est après `nowTime` (plan
 * `documentation/commandes/passation/plan-retrait-du-jour-sur-stock.md`, § 3.1).
 * Un créneau en cours passe : le client peut arriver dans le quart d'heure.
 *
 * Sans créneau, rien à juger ici : `ensureWindowChosen` refuse la commande
 * qui n'en porte pas.
 *
 * @param nowTime `HH:MM`, l'heure de Paris à l'horloge du serveur — la même
 *   écriture que `window.end`, qui se compare donc comme une chaîne.
 */
export function shelfSlotAhead(
  window: FulfillmentWindow | null | undefined,
  nowTime: string,
): boolean {
  return window === null || window === undefined || window.end > nowTime;
}

/**
 * **La garde de la saisie hors du comptoir** : le commercial pose l'heure où
 * le client VIENDRA, un créneau déjà fini est une erreur de saisie. Au
 * comptoir, le client est devant le vendeur et aucune heure n'est jugée
 * (`pickupLeftToday`) ; un client en ligne a la garde de sa porte (un créneau
 * qui commence après maintenant). Seule la saisie du commercial passe ici.
 *
 * @throws {ShelfSlotPastError} la saisie du commercial porte un créneau fini.
 */
export function ensureShelfSlotAhead(
  window: FulfillmentWindow | null | undefined,
  entryOrigin: OrderEntryOrigin | null,
  nowTime: string,
): void {
  if (entryOrigin === null || entryOrigin === COUNTER_ENTRY) {
    return;
  }
  if (!shelfSlotAhead(window, nowTime)) {
    throw new ShelfSlotPastError(window?.end ?? nowTime);
  }
}
