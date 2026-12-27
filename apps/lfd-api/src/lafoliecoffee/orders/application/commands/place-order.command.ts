import type { OrderPaymentIntent, PlaceOrderPayload, SettlementRegime } from "@lfd/contracts";

import type { OrderConsentBuyer } from "../services/order-marketing-consent.js";

/**
 * Passe une commande pour le client `actorUserId`.
 *
 * 🔴 **La société est un PARAMÈTRE, plus un champ du payload.** Elle est résolue
 * au serveur — par le guard, depuis les rattachements — et le contrôleur la
 * transmet ici. Un client ne peut donc plus en nommer une autre : le mur devient
 * inexprimable au lieu d'être vérifié à chaque lecture.
 *
 * Elle reste un paramètre explicite plutôt qu'une lecture du contexte dans le
 * handler : c'est ce qui permet au semis et aux tests de commander pour une
 * société sans monter de requête HTTP, et ce qui garde le handler pur de tout
 * ambiant.
 *
 * `null` = commande personnelle. Le mur (membre) ne s'applique que si une
 * entreprise est visée ; sinon, seul l'acteur connecté possède la commande.
 */
export class PlaceOrderCommand {
  constructor(
    readonly actorUserId: string,
    readonly payload: PlaceOrderPayload,
    readonly companyId: string | null,
    /**
     * L'adresse du compte et sa preuve, lues dans le principal, pour la case
     * « recevoir les offres » (plan de désinscription, C2). `null` hors d'une
     * requête du client (semis) : la case n'y est pas.
     */
    readonly consentBuyer: OrderConsentBuyer | null = null,
  ) {}
}

/**
 * Résultat de la passation : la commande créée, plus — quand une **carte** est
 * requise (pas d'entreprise, ou entreprise non active / `per_order`) et un total
 * > 0 — l'intention de paiement à régler. `payment` absent = facturé sur terme
 * différé (entreprise active), rien à encaisser au checkout.
 */
export interface PlaceOrderResult {
  readonly id: string;
  readonly orderNumber: string;
  readonly payment?: OrderPaymentIntent;
  /** Le régime de la commande passée — la confirmation en dépend (F5). */
  readonly settlement: SettlementRegime;
  /** La commande écrite aura sa propre facture, rejeu compris ; absent sinon. */
  readonly separateInvoice?: true;
}
