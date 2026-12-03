import type { InvoiceRecapView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { CollectionBatchReader } from "../../domain/ports/collection-batch.reader.js";
import { InvoiceDownloadsReader } from "../../domain/ports/invoice-downloads.reader.js";
import { InvoicePaymentDeclarationsReader } from "../../../../invoicing/invoice/domain/ports/invoice-payment-declarations.js";
import { InvoicePeriodsReader } from "../../domain/ports/invoice-periods.reader.js";
import { InvoiceRecapReader } from "../../domain/ports/invoice-recap.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import { readRecapCycleNamer } from "../invoice-recap-cycle-support.js";
import {
  fileNamesOf,
  fileStemOf,
  monthBounds,
  recapRowOf,
  recapTotalsOf,
} from "../invoice-recap-support.js";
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
    private readonly downloads: InvoiceDownloadsReader,
    private readonly authors: StaffAuthorDirectory,
    private readonly declarations: InvoicePaymentDeclarationsReader,
  ) {}

  async execute(query: GetInvoiceRecapQuery): Promise<InvoiceRecapView> {
    const { fromDay, toDay } = monthBounds(query.month);
    const read = await this.recap.issuedBetween(fromDay, toDay);
    const collections = read.flatMap(({ collection }) => (collection === null ? [] : [collection]));
    const ids = read.map(({ invoice }) => invoice.id);
    const [periods, nameCycle, downloads, declarations] = await Promise.all([
      this.periods.periodsOf(ids),
      readRecapCycleNamer(
        {
          modeDates: this.modeDates,
          payerModes: this.payerModes,
          batches: this.batches,
          periods: this.periods,
        },
        collections,
      ),
      this.downloads.ofInvoices(ids),
      this.declarations.ofInvoices(ids),
    ]);
    const names = await this.authors.identify([
      ...[...downloads.values()].flatMap((entries) => entries.map((entry) => entry.staffId)),
      ...[...declarations.values()].flatMap((entries) => entries.map((entry) => entry.staffId)),
    ]);
    const fileNames = fileNamesOf(
      read.map(({ invoice, tradeName }) =>
        fileStemOf(invoice, tradeName, periods.get(invoice.id) ?? null),
      ),
    );
    const rows = read.map(({ invoice, tradeName, collection }, index) => {
      const gestures = declarations.get(invoice.id) ?? [];
      return recapRowOf(
        invoice,
        tradeName,
        periods.get(invoice.id) ?? null,
        collection === null ? null : nameCycle(collection),
        {
          unresolvedReturn: collection?.unresolvedReturn ?? false,
          declared: gestures[0]?.state ?? null,
        },
        {
          fileName: fileNames[index] ?? `${invoice.toState().number}.pdf`,
          downloads: (downloads.get(invoice.id) ?? []).map((entry) => ({
            byName: names.nameOf(entry.staffId),
            at: entry.at.toISOString(),
          })),
          declarations: gestures.map((entry) => ({
            state: entry.state,
            byName: names.nameOf(entry.staffId),
            at: entry.at.toISOString(),
          })),
        },
      );
    });
    return { month: query.month, rows, ...recapTotalsOf(rows) };
  }
}
