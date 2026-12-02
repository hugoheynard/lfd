import type { InvoiceRecapView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { CollectionBatchReader } from "../../domain/ports/collection-batch.reader.js";
import { InvoicePeriodsReader } from "../../domain/ports/invoice-periods.reader.js";
import { InvoiceRecapReader } from "../../domain/ports/invoice-recap.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import { UnpaidTransferInvoicesReader } from "../../domain/ports/unpaid-transfer-invoices.reader.js";
import { parisDayOf } from "../../domain/services/collection-test-file.js";
import { transferArrearsOf } from "../../domain/services/transfer-arrears.js";
import { readRecapCycleNamer } from "../invoice-recap-cycle-support.js";
import { monthBounds, recapRowOf, recapTotalsOf } from "../invoice-recap-support.js";
import { GetInvoiceRecapQuery } from "./issued-invoice-queries.js";

/**
 * Les pièces émises sur un mois, toutes sociétés : leur période facturée, le
 * cycle de prélèvement qui les encaisse, et leur règlement vu de façon
 * optimiste — réglée sauf rejet bancaire non résolu ou virement échu non
 * reçu, jugé au jour de Paris comme « Virements en retard ».
 */
@QueryHandler(GetInvoiceRecapQuery)
export class GetInvoiceRecapHandler implements IQueryHandler<
  GetInvoiceRecapQuery,
  InvoiceRecapView
> {
  constructor(
    private readonly recap: InvoiceRecapReader,
    private readonly periods: InvoicePeriodsReader,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly batches: CollectionBatchReader,
    private readonly unpaidTransfers: UnpaidTransferInvoicesReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetInvoiceRecapQuery): Promise<InvoiceRecapView> {
    const { fromDay, toDay } = monthBounds(query.month);
    const read = await this.recap.issuedBetween(fromDay, toDay);
    const collections = read.flatMap(({ collection }) => (collection === null ? [] : [collection]));
    const [periods, nameCycle, unpaid] = await Promise.all([
      this.periods.periodsOf(read.map(({ invoice }) => invoice.id)),
      readRecapCycleNamer(
        {
          modeDates: this.modeDates,
          payerModes: this.payerModes,
          batches: this.batches,
          periods: this.periods,
        },
        collections,
      ),
      this.unpaidTransfers.unpaid({ legalEntityId: null, payerCompanyId: null }),
    ]);
    const overdueByInvoice = new Map(
      transferArrearsOf(unpaid, parisDayOf(this.clock.now())).map((arrear) => [
        arrear.invoiceId,
        arrear.overdue,
      ]),
    );
    const rows = read.map(({ invoice, tradeName, collection }) =>
      recapRowOf(
        invoice,
        tradeName,
        periods.get(invoice.id) ?? null,
        collection === null ? null : nameCycle(collection),
        {
          unresolvedReturn: collection?.unresolvedReturn ?? false,
          unpaidTransferOverdue: overdueByInvoice.get(invoice.id) ?? null,
        },
      ),
    );
    return { month: query.month, rows, ...recapTotalsOf(rows) };
  }
}
