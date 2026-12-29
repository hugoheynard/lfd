import type { ManualQuoteDetailView, ManualQuoteSummaryView } from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { SelectedInvoiceHeaders } from "../../../../invoicing/channels/readings/index.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/index.js";
import { ManualQuote, type ManualQuoteState } from "../domain/entities/manual-quote.js";
import { AccountingActivitiesReader } from "../domain/ports/accounting-activity.repository.js";
import { ManualQuotesReader } from "../domain/ports/manual-quote.repository.js";
import { manualCalculationViewOf } from "./manual-invoice-calculation-view.js";
import { ManualQuoteNoticeStatus } from "./manual-quote-notice-status.js";
import { manualQuotePayloadOf } from "./manual-quote-payload.js";

/**
 * **Ce que l'écran lit d'un devis libre** (`plan-facture-libre.md`, § 2.12
 * decies) : la ligne de la liste — l'état lu au jour de Paris (« expiré » se
 * juge ici, jamais écrit), la société, l'activité, la facture liée — et le
 * détail, qui ajoute la saisie, les montants figés et l'état de l'e-mail.
 * Noms et numéros relus par lot, jamais par jointure.
 */
@Injectable()
export class ManualQuoteViews {
  constructor(
    private readonly entities: EntityNames,
    private readonly activities: AccountingActivitiesReader,
    private readonly headers: SelectedInvoiceHeaders,
    private readonly quotes: ManualQuotesReader,
    private readonly notices: ManualQuoteNoticeStatus,
  ) {}

  async summaries(
    quotes: readonly ManualQuoteState[],
    at: Date,
  ): Promise<readonly ManualQuoteSummaryView[]> {
    const lookups = await this.lookupsOf(quotes);
    const today = instantToLocal(at).day;
    return quotes.map((quote) => summaryOf(quote, lookups, today));
  }

  /** Les noms des sociétés et des activités, les numéros des factures : un lot chacun. */
  private async lookupsOf(quotes: readonly ManualQuoteState[]): Promise<Lookups> {
    const invoiceIds = quotes.flatMap((quote) =>
      quote.invoiceId === null ? [] : [quote.invoiceId],
    );
    const [names, activities, invoices] = await Promise.all([
      this.entities.namesOf([...new Set(quotes.map((quote) => quote.legalEntityId))]),
      this.activities.byIds([...new Set(quotes.map((quote) => quote.activityId))]),
      invoiceIds.length === 0
        ? Promise.resolve([])
        : this.headers.select({ amongIds: invoiceIds, type: "380" }),
    ]);
    return {
      entities: names,
      activities: new Map(activities.map((activity) => [activity.id, activity.name])),
      invoices: new Map(invoices.map((header) => [header.id, header.number])),
    };
  }

  async detail(quote: ManualQuoteState, at: Date): Promise<ManualQuoteDetailView> {
    const [lookups, notice, source] = await Promise.all([
      this.lookupsOf([quote]),
      this.notices.of(quote),
      quote.duplicatedFromId === null
        ? Promise.resolve(null)
        : this.quotes.byId(quote.duplicatedFromId),
    ]);
    return {
      ...summaryOf(quote, lookups, instantToLocal(at).day),
      payload: manualQuotePayloadOf(quote),
      deliveryPeriod: { start: quote.deliveredOn, end: quote.deliveredUntil },
      calculation: manualCalculationViewOf(quote.amounts),
      sentAt: quote.sentAt?.toISOString() ?? null,
      declineReason: quote.declineReason,
      duplicatedFrom: source === null ? null : { id: source.id, number: source.number },
      signed:
        quote.signed === null
          ? null
          : {
              fileName: quote.signed.fileName,
              receivedAt: quote.signed.receivedAt.toISOString(),
            },
      notice,
    };
  }
}

interface Lookups {
  readonly entities: ReadonlyMap<string, string>;
  readonly activities: ReadonlyMap<string, string>;
  readonly invoices: ReadonlyMap<string, string>;
}

function summaryOf(
  quote: ManualQuoteState,
  lookups: Lookups,
  today: string,
): ManualQuoteSummaryView {
  return {
    id: quote.id,
    number: quote.number,
    state: ManualQuote.restore(quote).stateOn(today),
    legalEntity: {
      id: quote.legalEntityId,
      name: lookups.entities.get(quote.legalEntityId) ?? null,
    },
    createdOn: instantToLocal(quote.createdAt).day,
    validUntil: quote.validUntil,
    buyerId: quote.buyer.kind === "company" ? quote.buyer.companyId : quote.buyer.oneOffBuyerId,
    buyerName: quote.buyerName,
    buyerKind: quote.buyerKind,
    activity: { id: quote.activityId, name: lookups.activities.get(quote.activityId) ?? null },
    totalHtCents: quote.amounts.vat.taxableBaseCents,
    totalTtcCents: quote.amounts.vat.totalCents,
    invoice:
      quote.invoiceId === null
        ? null
        : { id: quote.invoiceId, number: lookups.invoices.get(quote.invoiceId) ?? null },
  };
}
