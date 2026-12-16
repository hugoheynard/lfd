import type { IssuedInvoicesView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { InvoicedClientNotFoundError } from "../../domain/errors/invoice-access-errors.js";
import { CompanyLabelReader } from "../../domain/ports/company-label.reader.js";
import { InvoicePeriodsReader } from "../../domain/ports/invoice-periods.reader.js";
import { PayerInvoices } from "../../../../invoicing/channels/readings/index.js";
import { issuedInvoicesOf } from "../issued-invoice-view-support.js";
import { ListCompanyInvoicesQuery } from "./issued-invoice-queries.js";
import { InvoiceOrderIdsReader } from "../../domain/ports/invoice-order-links.js";
import { ChorusStandings } from "../../../../invoicing/channels/readings/index.js";

/**
 * Les factures et avoirs d'une société, pour l'onglet « Facturation » de sa fiche (E6).
 *
 * La société n'est cherchée que si la liste est vide : une pièce suffit à prouver
 * qu'elle existe, et chaque lecture de base se paie.
 *
 * @throws {InvoicedClientNotFoundError} aucune pièce, et aucun client à cet identifiant.
 */
@QueryHandler(ListCompanyInvoicesQuery)
export class ListCompanyInvoicesHandler implements IQueryHandler<
  ListCompanyInvoicesQuery,
  IssuedInvoicesView
> {
  constructor(
    private readonly payerInvoices: PayerInvoices,
    private readonly periods: InvoicePeriodsReader,
    private readonly chorus: ChorusStandings,
    private readonly orderIds: InvoiceOrderIdsReader,
    private readonly labels: CompanyLabelReader,
  ) {}

  async execute(query: ListCompanyInvoicesQuery): Promise<IssuedInvoicesView> {
    const view = await issuedInvoicesOf(
      {
        payerInvoices: this.payerInvoices,
        periods: this.periods,
        chorus: this.chorus,
        orderIds: this.orderIds,
      },
      query.companyId,
    );
    if (view.invoices.length === 0 && (await this.labels.labelOf(query.companyId)) === null) {
      throw new InvoicedClientNotFoundError(query.companyId);
    }
    return view;
  }
}
