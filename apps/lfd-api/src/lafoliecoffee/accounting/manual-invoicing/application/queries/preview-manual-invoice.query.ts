import type { PreviewManualInvoicePayload } from "@lfd/backoffice-contracts";

/** Le calcul d'une saisie de facture libre, sans rien écrire. */
export class PreviewManualInvoiceQuery {
  constructor(readonly payload: PreviewManualInvoicePayload) {}
}
