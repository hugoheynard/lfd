import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";
import type { PayerCardInvoicingView } from "@lfd/backoffice-contracts";

import { Clock } from "../../../../platform/time/clock.js";
import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import { BillingPayerNotFoundError } from "../../domain/errors/billing-mode-errors.js";
import { LegalEntityReader } from "../../domain/ports/legal-entity.reader.js";
import { PayerCardInvoicingReader } from "../../domain/ports/payer-card-invoicing.reader.js";
import { PayerStandingReader } from "../../domain/ports/payer-standing.reader.js";
import { cardGroupingAt } from "../../domain/services/card-grouping-timeline.js";
import { collectionMeansPayerOf } from "../../domain/services/collection-means-payer.js";
import { GetPayerCardInvoicingQuery } from "./get-payer-card-invoicing.query.js";

/**
 * La facture des paiements par carte d'un compte : en vigueur (par commande
 * s'il n'a rien changé), depuis quand, et le programmé. Un site qui suit la
 * facturation de son principal lit le réglage du principal, qui est nommé.
 */
@QueryHandler(GetPayerCardInvoicingQuery)
export class GetPayerCardInvoicingHandler implements IQueryHandler<
  GetPayerCardInvoicingQuery,
  PayerCardInvoicingView
> {
  constructor(
    private readonly entities: LegalEntityReader,
    private readonly standings: PayerStandingReader,
    private readonly cardInvoicing: PayerCardInvoicingReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetPayerCardInvoicingQuery): Promise<PayerCardInvoicingView> {
    if ((await this.entities.byId(query.legalEntityId)) === null) {
      throw new LegalEntityNotFoundError(query.legalEntityId);
    }
    const now = this.clock.now();
    const standing = await this.standings.standingOf(query.companyId, now);
    if (standing === null) {
      throw new BillingPayerNotFoundError(query.companyId);
    }
    const { payer, followed } = collectionMeansPayerOf(standing, now);
    const entries = await this.cardInvoicing.entriesOf(query.legalEntityId, payer.id);
    const inForce = cardGroupingAt(entries, now);
    const scheduled = entries.find(
      (entry) => entry.cancelledAt === null && entry.effectiveFrom > now,
    );
    return {
      legalEntityId: query.legalEntityId,
      companyId: query.companyId,
      payerCompanyId: payer.id,
      followsPayer: followed ? payer : null,
      grouping: inForce.grouping,
      since: inForce.since?.toISOString() ?? null,
      scheduled:
        scheduled === undefined
          ? null
          : {
              grouping: scheduled.grouping,
              effectiveAt: scheduled.effectiveFrom.toISOString(),
              reason: scheduled.reason,
            },
    };
  }
}
