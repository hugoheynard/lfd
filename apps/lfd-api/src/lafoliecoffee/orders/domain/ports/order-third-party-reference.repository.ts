import type { OrderThirdPartyReference } from "../entities/order-third-party-reference.js";

/** La commande relue sous son verrou, et son client — le sujet du fait. */
export interface LockedOrderThirdPartyReference {
  readonly thirdParty: OrderThirdPartyReference;
  readonly placedByUserId: string;
}

/**
 * Port d'**écriture** de la référence d'application tierce — il prend
 * l'agrégat. À part d'`OrderRepository` (ISP) : noter la référence n'écrit
 * rien d'autre de la commande.
 */
export abstract class OrderThirdPartyReferenceRepository {
  /**
   * Verrouille la ligne de la commande (`SELECT … FOR UPDATE`) et la relit ;
   * `null` : commande inconnue. Dans une unité de travail.
   */
  abstract lock(orderId: string): Promise<LockedOrderThirdPartyReference | null>;

  /** Écrit la référence — rien d'autre de la commande. */
  abstract save(thirdParty: OrderThirdPartyReference): Promise<void>;
}
