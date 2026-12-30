import type { InvoiceCollectionState } from "../entities/invoice-collection.js";

/** Une facture libre qui attend un prélèvement (`due`), ou qu'un lot a écartée. */
export interface CollectableManualInvoice {
  readonly invoiceId: string;
  readonly number: string;
  /** Le client facturé ; il est aussi le payeur. */
  readonly payerId: string;
  readonly issuedAt: Date;
  readonly amountCents: number;
  readonly collection: InvoiceCollectionState;
}

/**
 * Port de LECTURE des factures libres qu'un lot peut prendre.
 *
 * Le moyen de paiement n'y est pas : une facture n'est suivie ici que si elle
 * a été émise au prélèvement.
 */
export abstract class ManualCollectionCandidatesReader {
  /**
   * Celles de la société qui facture, et d'elle seule : une société ne
   * prélève pas la facture d'une autre.
   *
   * @param lock `true` pour constituer : verrouille chaque ligne avant de la
   *        relire (à appeler sous `UnitOfWork.run`). L'aperçu ne verrouille rien.
   */
  abstract open(legalEntityId: string, lock: boolean): Promise<readonly CollectableManualInvoice[]>;
}
