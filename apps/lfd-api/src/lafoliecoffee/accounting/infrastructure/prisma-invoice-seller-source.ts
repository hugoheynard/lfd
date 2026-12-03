import { Injectable } from "@nestjs/common";

import { IssuerSettings } from "../../../invoicing/channels/readings/issuer-settings.js";
import { CreditorAccountOf } from "../../../legal-entities/channels/readings/creditor-account-of.js";
import { PrintableIdentity } from "../../../legal-entities/channels/readings/printable-identity.js";
import { InvoiceIssuerSettings } from "../domain/entities/invoice-issuer-settings.js";
import { LegalEntityNotFoundError } from "../domain/errors/accounting-errors.js";
import { InvoiceIssuerMissingError } from "../domain/errors/entity-settings-errors.js";
import { InvoiceSellerSource } from "../domain/ports/invoice-seller-source.js";
import {
  composedInvoiceSeller,
  type ComposedInvoiceSeller,
} from "../domain/services/invoice-seller-composition.js";

/**
 * Le vendeur, de trois lectures nommées : l'identité et le compte créancier
 * (`legal-entities`), la facturation de l'entité (`invoicing`).
 */
@Injectable()
export class PrismaInvoiceSellerSource extends InvoiceSellerSource {
  constructor(
    private readonly identities: PrintableIdentity,
    private readonly creditors: CreditorAccountOf,
    private readonly issuerSettings: IssuerSettings,
  ) {
    super();
  }

  async sellerOf(legalEntityId: string): Promise<ComposedInvoiceSeller | null> {
    const identity = await this.identities.of(legalEntityId);
    if (identity === null) {
      return null;
    }
    const creditor = await this.creditors.of(legalEntityId);
    if (creditor === null) {
      throw new LegalEntityNotFoundError(legalEntityId);
    }
    const [issuer] = await this.issuerSettings.of([legalEntityId]);
    if (issuer === undefined) {
      throw new InvoiceIssuerMissingError(legalEntityId);
    }
    return composedInvoiceSeller(identity, creditor, InvoiceIssuerSettings.reconstitute(issuer));
  }
}
