import type { OrderEventOriginView } from "@lfd/backoffice-contracts";

/**
 * **De quel événement vient une commande** — déclaré ET implémenté par les
 * événements, lu par la fiche de la commande.
 */
export abstract class EventOrderOrigins {
  /** `null` : elle n'est partie d'aucun bon. Une commande annulée garde son origine. */
  abstract originOf(orderId: string): Promise<OrderEventOriginView | null>;
}
