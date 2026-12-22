import type { EstablishRetailInvoicePayload } from "@lfd/backoffice-contracts";

/** « Établir la facture » d'une vente à un particulier ; rend l'identifiant de la facture. */
export class EstablishRetailInvoiceCommand {
  constructor(
    readonly orderId: string,
    readonly payload: EstablishRetailInvoicePayload,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
