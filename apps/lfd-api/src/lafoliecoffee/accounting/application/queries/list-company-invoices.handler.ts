import type { IssuedInvoicesView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { InvoicePeriodsReader } from "../../domain/ports/invoice-periods.reader.js";
import { PayerInvoices } from "../../../../invoicing/channels/readings/index.js";
import { issuedInvoicesOf } from "../issued-invoice-view-support.js";
import { ListCompanyInvoicesQuery } from "./issued-invoice-queries.js";
import { InvoiceOrderIdsReader } from "../../domain/ports/invoice-order-links.js";
import { ChorusDepositStandingsReader } from "../../domain/ports/chorus-deposit-standings.reader.js";

/** Les factures et avoirs d'une société, pour l'onglet « Facturation » de sa fiche (E6). */
@QueryHandler(ListCompanyInvoicesQuery)
export class ListCompanyInvoicesHandler implements IQueryHandler<
  ListCompanyInvoicesQuery,
  IssuedInvoicesView
> {
  constructor(
    private readonly payerInvoices: PayerInvoices,
    private readonly periods: InvoicePeriodsReader,
    private readonly chorus: ChorusDepositStandingsReader,
    private readonly orderIds: InvoiceOrderIdsReader,
  ) {}

  execute(query: ListCompanyInvoicesQuery): Promise<IssuedInvoicesView> {
    return issuedInvoicesOf(
      {
        payerInvoices: this.payerInvoices,
        periods: this.periods,
        chorus: this.chorus,
        orderIds: this.orderIds,
      },
      query.companyId,
    );
  }
}
