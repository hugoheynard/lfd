import type { InvoicePaymentDeclarationState } from "@lfd/backoffice-contracts";

/** « Cette facture est impayée » / « elle est payée » — un geste, inscrit au registre. */
export class DeclareInvoicePaymentCommand {
  constructor(
    readonly invoiceId: string,
    readonly state: InvoicePaymentDeclarationState,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran : un double clic n'inscrit qu'un geste. */
    readonly intentKey: string,
  ) {}
}
