import type { CollectionBatchView, CollectionCycleView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import {
  CollectionBatchReader,
  type StoredBatchView,
} from "../../domain/ports/collection-batch.reader.js";
import { InvoicePeriodsReader } from "../../domain/ports/invoice-periods.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import type { BillingCycle } from "../../domain/services/billing-cycle.js";
import { earlierCycleOf } from "../../domain/services/earlier-cycle.js";
import { lotPayerModes, lotPayerPeriods } from "../../domain/services/lot-payer-modes.js";
import { readInvoicingCalendar } from "../invoicing-calendar-support.js";
import { GetCollectionCycleQuery } from "./collection-batch-queries.js";

/**
 * Les lots d'une entité, les commandes et les factures libres écartées — l'écran du cycle. Chaque
 * lot porte les modes des clients qu'il prélève (Hugo, 2026-10-12), lus sur
 * le calendrier de l'entité et la période rangée de chaque facture. Le rejet
 * déclaré d'un lot nomme son auteur par l'annuaire (une lecture par vue).
 */
@QueryHandler(GetCollectionCycleQuery)
export class GetCollectionCycleHandler implements IQueryHandler<
  GetCollectionCycleQuery,
  CollectionCycleView
> {
  constructor(
    private readonly batches: CollectionBatchReader,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly periods: InvoicePeriodsReader,
    private readonly authors: StaffAuthorDirectory,
  ) {}

  async execute(query: GetCollectionCycleQuery): Promise<CollectionCycleView> {
    const [stored, exclusions, invoiceExclusions, calendar] = await Promise.all([
      this.batches.list(query.legalEntityId),
      this.batches.exclusions(),
      this.batches.invoiceExclusions(query.legalEntityId),
      readInvoicingCalendar(
        { modeDates: this.modeDates, payerModes: this.payerModes },
        query.legalEntityId,
      ),
    ]);
    const periods = await this.periodsOf(stored);
    const authors = await this.authors.identify(
      stored.map((batch) => batch.rejection?.byStaffId ?? null),
    );
    const batches = stored.map(
      ({ payerRefs, rejection, lines, ...batch }): CollectionBatchView => ({
        ...batch,
        lines: lines.map(({ invoiceIds, priorOrderCount, ...line }) => ({
          ...line,
          earlierCycle: earlierCycleOf(
            { invoiceIds, priorOrderCount },
            periods,
            new Date(batch.cycleClosesAt),
          ),
        })),
        payerModes: lotPayerModes(
          calendar,
          lotPayerPeriods(
            payerRefs,
            (id) => periods.get(id)?.closesAt,
            new Date(batch.cycleClosesAt),
          ),
        ),
        rejection:
          rejection === null
            ? null
            : {
                at: rejection.at,
                reason: rejection.reason,
                byName: authors.nameOf(rejection.byStaffId),
              },
      }),
    );
    return { batches, exclusions, invoiceExclusions };
  }

  /** Les périodes des factures de tous les lots — une lecture, pour les modes et pour le cycle de chaque ligne. */
  private async periodsOf(
    stored: readonly StoredBatchView[],
  ): Promise<ReadonlyMap<string, BillingCycle>> {
    const invoiceIds = stored.flatMap((batch) =>
      batch.payerRefs.flatMap((ref) => (ref.invoiceId === null ? [] : [ref.invoiceId])),
    );
    return invoiceIds.length === 0 ? new Map() : this.periods.periodsOf(invoiceIds);
  }
}
