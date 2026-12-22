import type { CardCollection } from "../../../../payment/channels/requests/index.js";

/**
 * Ce que l'acheteur reçoit en payant (`plan-e4.md`, § 9) : la commande, son
 * montant et l'instruction de collecte du prestataire. La clé publique du
 * compte se relit ensuite sur la commande (`…/purchases/:id/card-key`).
 */
export interface FolieEventPaymentStartView {
  readonly purchaseId: string;
  readonly amountCents: number;
  readonly collection: CardCollection;
}

/** La forme vit dans les contrats du back-office, qui la lit. */
export type { FolieEventRefundDueView } from "@lfd/backoffice-contracts";
