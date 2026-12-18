import type { InvoiceCardSettlement } from "../entities/invoice-card-settlement.js";

/**
 * Port d'ÉCRITURE des **règlements par carte** du bloc : l'agrégat chargé,
 * l'agrégat rendu. S'exécute dans la transaction de l'appelant (`payment`),
 * sous le verrou de la facture (`InvoiceLock`).
 */
export abstract class InvoiceCardSettlementRepository {
  /** Le règlement de la facture, ou `null` si elle n'en a pas. */
  abstract load(invoiceId: string): Promise<InvoiceCardSettlement | null>;

  /** Écrit le règlement neuf, ou son remboursé — rien d'autre ne change. */
  abstract save(settlement: InvoiceCardSettlement): Promise<void>;
}
