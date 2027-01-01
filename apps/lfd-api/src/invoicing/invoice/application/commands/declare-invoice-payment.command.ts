import type {
  InvoicePaymentDeclarationState,
  InvoiceUnpaidMotive,
} from "@lfd/backoffice-contracts";

/** « Impayée », « payée », ou « je retire l'impayé » — un geste, inscrit au registre. */
export class DeclareInvoicePaymentCommand {
  constructor(
    readonly invoiceId: string,
    readonly state: InvoicePaymentDeclarationState,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran : un double clic n'inscrit qu'un geste. */
    readonly intentKey: string,
    /** Le motif d'un impayé ; `null` sinon. */
    readonly reason: InvoiceUnpaidMotive | null = null,
  ) {}
}
