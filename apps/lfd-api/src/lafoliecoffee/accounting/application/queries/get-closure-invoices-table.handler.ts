import type { ClosureInvoicesTableView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { InvoiceHeaders } from "../../../../invoicing/channels/readings/invoice-headers.js";
import { ClosureBoardSource } from "../../adjustments/application/services/closure-board-source.js";
import { closureBoard } from "../../adjustments/domain/services/closure-board.js";
import { NotABillingClosureError } from "../../domain/errors/monthly-invoice-errors.js";
import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { MonthlyInvoicesReader } from "../../domain/ports/monthly-invoices.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import { PayerNamesReader } from "../../domain/ports/payer-names.reader.js";
import { parsePeriodClosure } from "../../domain/services/invoicing-closures.js";
import { readInvoicingCalendar } from "../invoicing-calendar-support.js";
import { ClosureBalanceReading } from "../services/closure-balance-reading.js";
import { closureInvoiceRows, type IssuedAmounts } from "../services/closure-invoice-rows.js";
import { unique } from "../unique-ids.js";
import { GetClosureInvoicesTableQuery } from "./collection-procedure-queries.js";

/**
 * **Les factures d'une clôture, une ligne par facture** (§ 13) : les émises
 * avec leurs montants figés, les devis rangés, et les factures à venir telles
 * que le tableau du pointage les range. Une lecture : rien n'est écrit.
 *
 * @throws {LegalEntityNotFoundError} l'entité n'existe pas.
 * @throws {NotABillingClosureError} l'instant n'est pas une clôture de l'entité.
 */
@QueryHandler(GetClosureInvoicesTableQuery)
export class GetClosureInvoicesTableHandler implements IQueryHandler<
  GetClosureInvoicesTableQuery,
  ClosureInvoicesTableView
> {
  constructor(
    private readonly source: ClosureBoardSource,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly invoices: MonthlyInvoicesReader,
    private readonly headers: InvoiceHeaders,
    private readonly names: PayerNamesReader,
    private readonly balance: ClosureBalanceReading,
  ) {}

  async execute(query: GetClosureInvoicesTableQuery): Promise<ClosureInvoicesTableView> {
    const closesAt = parsePeriodClosure(query.periodClosesAt);
    const [, calendar] = await Promise.all([
      this.source.assertEntity(query.legalEntityId),
      readInvoicingCalendar(
        { modeDates: this.modeDates, payerModes: this.payerModes },
        query.legalEntityId,
      ),
    ]);
    if (!calendar.isClosure(closesAt)) {
      throw new NotABillingClosureError(closesAt);
    }
    const [facts, read] = await Promise.all([
      this.source.read(query.legalEntityId, calendar, [closesAt]),
      this.invoices.ofPeriod(query.legalEntityId, closesAt),
    ]);
    const [board] = closureBoard(facts, [closesAt]);
    const payerIds = unique([
      ...read.invoices.map((invoice) => invoice.payerCompanyId),
      ...read.periodQuotes.map((quote) => quote.payerCompanyId),
      ...(board?.groups ?? []).map((group) => group.payerId),
    ]);
    const [headers, names] = await Promise.all([
      this.headers.byIds(read.invoices.map((invoice) => invoice.invoiceId)),
      this.names.ofCompanies(payerIds),
    ]);
    const issuedAmounts = new Map<string, IssuedAmounts>(
      headers.map((header) => [
        header.id,
        {
          htCents: header.totalHtCents,
          vatCents: header.totalVatCents,
          ttcCents: header.totalTtcCents,
        },
      ]),
    );
    const rows = closureInvoiceRows({
      closesAt,
      board,
      issued: read.invoices,
      issuedAmounts,
      shelvedQuotes: read.periodQuotes,
      names,
    });
    return {
      rows,
      balance: await this.balance.read(query.legalEntityId, read.invoices, rows),
    };
  }
}
