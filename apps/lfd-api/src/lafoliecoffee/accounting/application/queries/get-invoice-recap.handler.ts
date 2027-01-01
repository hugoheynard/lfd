import type { InvoiceRecapView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { CollectionBatchReader } from "../../domain/ports/collection-batch.reader.js";
import { InvoiceDownloads } from "../../../../invoicing/channels/readings/invoice-downloads.js";
import {
  InvoiceCardSettlements,
  declaredStateOf,
  InvoicePaymentDeclarationsReader,
} from "../../../../invoicing/channels/readings/index.js";
import { isCardToPay } from "../../../../invoicing/channels/body/index.js";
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
import { recapEntitiesOf, recapSummaryOf } from "../invoice-recap-summary.js";
import { GetInvoiceRecapQuery } from "./issued-invoice-queries.js";

/**
 * Les pièces émises sur un mois, toutes sociétés ou une seule : leur période
 * facturée, le cycle de prélèvement qui les encaisse, leur règlement vu de
 * façon optimiste (`settlementOf`), et les chiffres du mois.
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
    private readonly downloads: InvoiceDownloads,
    private readonly authors: StaffAuthorDirectory,
    private readonly declarations: InvoicePaymentDeclarationsReader,
    private readonly cardSettlements: InvoiceCardSettlements,
  ) {}

  async execute(query: GetInvoiceRecapQuery): Promise<InvoiceRecapView> {
    const { fromDay, toDay } = monthBounds(query.month);
    const read = await this.recap.issuedBetween(fromDay, toDay);
    const collections = read.flatMap(({ collection }) => (collection === null ? [] : [collection]));
    const ids = read.map(({ invoice }) => invoice.id);
    const [periods, nameCycle, downloads, declarations, cardSettled] = await Promise.all([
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
      this.cardSettlements.of(ids),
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
          declared: declaredStateOf(gestures),
          awaitingCard: isCardToPay(invoice.toState()) && !cardSettled.has(invoice.id),
        },
        {
          fileName: fileNames[index] ?? `${invoice.toState().number}.pdf`,
          downloads: (downloads.get(invoice.id) ?? []).map((entry) => ({
            byName: names.nameOf(entry.staffId),
            at: entry.at.toISOString(),
          })),
          declarations: gestures.map((entry) => ({
            state: entry.state,
            reason: entry.reason,
            byName: names.nameOf(entry.staffId),
            at: entry.at.toISOString(),
          })),
        },
      );
    });
    // Les noms de PDF se numérotent sur le mois entier, toutes sociétés, comme
    // l'archive : l'entité demandée ne retire des lignes qu'ensuite.
    const kept = rows.filter(
      (_, index) =>
        query.legalEntityId === null ||
        read[index]?.invoice.toState().seller.legalEntityId === query.legalEntityId,
    );
    return {
      month: query.month,
      entities: recapEntitiesOf(read),
      summary: recapSummaryOf(kept),
      rows: kept,
      ...recapTotalsOf(kept),
    };
  }
}
