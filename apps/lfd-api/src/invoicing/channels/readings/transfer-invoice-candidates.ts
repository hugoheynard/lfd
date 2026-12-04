import type { InvoiceHeader } from "./invoice-record.js";

/** Un payeur chez une société : la clé d'un moyen de règlement. */
export interface PayerAtEntity {
  readonly legalEntityId: string;
  readonly payerCompanyId: string;
}

/** Le filtre des factures au virement qui restent à rapprocher. */
export interface TransferInvoiceCandidatesQuery {
  /** Le code du moyen figé (`payment_means.code`) qui dit « virement ». */
  readonly meansCode: string;
  /** Les payeurs que l'appelant tient pour passés au virement depuis l'émission. */
  readonly alsoPayers: readonly PayerAtEntity[];
  readonly legalEntityId: string | null;
  readonly payerCompanyId: string | null;
}

/**
 * **Les factures (380) au virement, candidates au rapprochement** : moyen
 * figé au virement, ou payeur que l'appelant donne pour passé au virement,
 * hors celles que le bloc sait réglées par virement
 * (`invoice_transfer_settlement`). Un payeur passé au virement entraîne
 * toutes ses factures, prélevées avant comprises : l'appelant les rejuge.
 */
export abstract class TransferInvoiceCandidates {
  /** Dans l'ordre des numéros. */
  abstract of(query: TransferInvoiceCandidatesQuery): Promise<readonly InvoiceHeader[]>;
}
