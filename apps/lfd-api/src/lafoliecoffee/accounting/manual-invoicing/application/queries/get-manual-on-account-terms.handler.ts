import type { ManualOnAccountTermsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../../platform/time/clock.js";
import { StatementBuyerReader } from "../../../domain/ports/statement-buyer.reader.js";
import {
  ManualInvoiceCompanyNotFoundError,
  OnAccountDirectDebitPayerError,
} from "../../domain/errors/manual-invoice-issuance-errors.js";
import { ManualInvoiceSettingsReader } from "../../domain/ports/manual-invoice-settings.repository.js";
import { ManualDirectDebit } from "../manual-direct-debit.js";
import { ManualInvoiceTerms } from "../manual-invoice-terms.js";
import { GetManualOnAccountTermsQuery } from "./get-manual-on-account-terms.query.js";

/**
 * **Ce que « Au compte » fera pour ce client**, avant d'émettre : son moyen, le
 * jour de son prochain prélèvement, ou le refus que l'émission opposerait,
 * jugé par le même code. L'écran ne calcule ni date ni règle.
 *
 * @throws {ManualInvoiceCompanyNotFoundError}
 */
@QueryHandler(GetManualOnAccountTermsQuery)
export class GetManualOnAccountTermsHandler implements IQueryHandler<
  GetManualOnAccountTermsQuery,
  ManualOnAccountTermsView
> {
  constructor(
    private readonly companies: StatementBuyerReader,
    private readonly settings: ManualInvoiceSettingsReader,
    private readonly terms: ManualInvoiceTerms,
    private readonly directDebit: ManualDirectDebit,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetManualOnAccountTermsQuery): Promise<ManualOnAccountTermsView> {
    const { legalEntityId, companyId } = query;
    const buyer = (await this.companies.buyersOf([companyId])).get(companyId);
    if (buyer === undefined) {
      throw new ManualInvoiceCompanyNotFoundError(companyId);
    }
    const at = this.clock.now();
    const means = await this.terms.meansOf(companyId, { legalEntityId, at });
    if (means !== "sepa_debit") {
      return { means, collectionDay: null, refusal: null };
    }
    try {
      const settings = await this.settings.of(legalEntityId);
      const { collectionDay } = await this.directDebit.termsOf(buyer, settings, at);
      return { means, collectionDay, refusal: null };
    } catch (error) {
      if (error instanceof OnAccountDirectDebitPayerError) {
        return { means, collectionDay: null, refusal: error.message };
      }
      throw error;
    }
  }
}
