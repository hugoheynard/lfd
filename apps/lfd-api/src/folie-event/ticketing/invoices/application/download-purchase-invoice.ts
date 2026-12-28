import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { InvoiceDocument } from "../../../../invoicing/channels/documents/index.js";
import { InvoiceDocuments } from "../../../../invoicing/channels/documents/invoice-documents.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { PurchaseInvoiceAccessReader } from "../domain/ports/purchase-invoice-access.reader.js";
import { PurchaseInvoiceNotFoundError } from "../domain/invoice-errors.js";

export class DownloadPurchaseInvoiceQuery {
  constructor(
    /** Le jeton du lien d'accès ; `null` : l'en-tête manque. */
    readonly accessToken: string | null,
  ) {}
}

/**
 * **La facture d'une commande, par « mes billets »** (`plan-e5.md`, § 12.5) :
 * le jeton du lien d'accès d'une commande ouvre sa facture, et rien d'autre.
 * Aucun e-mail ne la porte ; l'acheteur la télécharge ici.
 *
 * Le PDF est rangé après l'émission ; s'il manque (rendu en échec), il se
 * rend ici, une fois (`ensureRendered` est idempotent et ne refait rien
 * d'une pièce rendue). Un jeton absent ou faux, une inscription, une offre,
 * une commande sans facture : le même 404.
 */
@QueryHandler(DownloadPurchaseInvoiceQuery)
export class DownloadPurchaseInvoiceHandler implements IQueryHandler<
  DownloadPurchaseInvoiceQuery,
  InvoiceDocument
> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly access: PurchaseInvoiceAccessReader,
    private readonly documents: InvoiceDocuments,
  ) {}

  /** @throws {PurchaseInvoiceNotFoundError} le jeton n'ouvre aucune facture. */
  async execute({ accessToken }: DownloadPurchaseInvoiceQuery): Promise<InvoiceDocument> {
    const holder = accessToken === null ? null : this.tokens.open(accessToken);
    if (holder?.kind !== "purchase") {
      throw new PurchaseInvoiceNotFoundError();
    }
    const found = await this.access.ofPurchase(holder.id);
    const document = found === null ? null : await this.documents.ensureRendered(found.invoiceId);
    if (document === null) {
      throw new PurchaseInvoiceNotFoundError();
    }
    return document;
  }
}
