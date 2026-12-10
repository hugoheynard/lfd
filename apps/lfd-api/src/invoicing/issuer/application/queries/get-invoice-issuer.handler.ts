import type { InvoiceIssuerView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { PrintableIdentity } from "../../../../legal-entities/channels/readings/printable-identity.js";
import { issuerSettingsOfRecord } from "../../../channels/issuer/issuer-settings-of-record.js";
import { IssuerSettings } from "../../../channels/readings/issuer-settings.js";
import { InvoiceIssuerMissingError } from "../../domain/errors/issuer-errors.js";
import { identityOrFail } from "../issuer-support.js";
import { GetInvoiceIssuerQuery } from "./get-invoice-issuer.query.js";

/**
 * L'émetteur d'une entité, lu par la **même lecture** que la fiche du commerce
 * (`IssuerSettings`, rebâtie par `issuerSettingsOfRecord`) : préfixe, gel du
 * préfixe et mentions ne peuvent pas dire autre chose ici que là.
 *
 * @throws {LegalEntityNotFoundError} aucune société sous cet identifiant.
 * @throws {InvoiceIssuerMissingError} la société existe sans sa ligne d'émetteur.
 */
@QueryHandler(GetInvoiceIssuerQuery)
export class GetInvoiceIssuerHandler implements IQueryHandler<
  GetInvoiceIssuerQuery,
  InvoiceIssuerView
> {
  constructor(
    private readonly entities: PrintableIdentity,
    private readonly settings: IssuerSettings,
  ) {}

  async execute(query: GetInvoiceIssuerQuery): Promise<InvoiceIssuerView> {
    await identityOrFail(this.entities, query.legalEntityId);
    const [record] = await this.settings.of([query.legalEntityId]);
    if (record === undefined) {
      throw new InvoiceIssuerMissingError(query.legalEntityId);
    }
    const issuer = issuerSettingsOfRecord(record);
    const terms = issuer.paymentTerms;
    return {
      legalEntityId: issuer.legalEntityId,
      invoicePaymentTerms: {
        latePenaltyRateBasisPoints: terms.latePenaltyRateBasisPoints,
        recoveryIndemnityCents: terms.recoveryIndemnityCents,
        earlyPaymentDiscount: terms.earlyPaymentDiscount,
      },
      invoicePrefix: issuer.invoicePrefix?.value ?? null,
      invoicePrefixFrozen: issuer.invoicePrefixFrozen,
      transferDueDaysAfterIssue: issuer.transferDueDaysAfterIssue,
    };
  }
}
