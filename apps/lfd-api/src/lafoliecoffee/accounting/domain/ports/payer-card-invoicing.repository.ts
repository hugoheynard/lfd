import type { NamedPayer } from "../entities/payer-billing-mode-history.js";
import type { PayerCardInvoicingHistory } from "../entities/payer-card-invoicing-history.js";

/** Port d'ÉCRITURE du réglage de facture carte d'un payeur : l'historique entier, chargé puis rendu. */
export abstract class PayerCardInvoicingRepository {
  abstract load(legalEntityId: string, payer: NamedPayer): Promise<PayerCardInvoicingHistory>;

  /** Insère les segments neufs, pose les annulations — rien d'autre ne s'écrit. */
  abstract save(history: PayerCardInvoicingHistory): Promise<void>;
}
