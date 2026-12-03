import type { Invoice } from "../../../../invoicing/invoice/domain/entities/invoice.js";

/** Le lot de prélèvement vivant qui encaisse une facture. */
export interface RecapCollection {
  readonly legalEntityId: string;
  readonly cycleClosesAt: Date;
  /** `AAAA-MM-JJ` — l'échéance figée ; `null` pour un lot d'avant les avis. */
  readonly collectionDay: string | null;
  /** Un retour bancaire (rejet, impayé) sur la ligne qui la prélève, pas encore résolu par un encaissement. */
  readonly unresolvedReturn: boolean;
}

/** Une pièce émise, l'enseigne de son payeur aujourd'hui, et son lot de prélèvement. */
export interface RecapInvoice {
  readonly invoice: Invoice;
  /** `null` : enseigne non renseignée. */
  readonly tradeName: string | null;
  /** `null` : aucun lot vivant ne la prélève (carte, virement, pas encore constitué). */
  readonly collection: RecapCollection | null;
}

/**
 * Les pièces émises entre deux jours, pour le récapitulatif de la
 * comptabilité. Port étroit : un consommateur, une méthode.
 */
export abstract class InvoiceRecapReader {
  /** `fromDay` inclus, `toDay` exclu (`AAAA-MM-JJ`), dans l'ordre d'émission. */
  abstract issuedBetween(fromDay: string, toDay: string): Promise<readonly RecapInvoice[]>;
}
