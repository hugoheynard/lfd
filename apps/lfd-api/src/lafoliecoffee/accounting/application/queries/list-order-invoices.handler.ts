import type { OrderInvoicesView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { InvoicePeriodsReader } from "../../domain/ports/invoice-periods.reader.js";
import { OrderInvoicesReader } from "../../domain/ports/order-invoices.reader.js";
import { orderInvoicesOf } from "../issued-invoice-view-support.js";
import { ListOrderInvoicesQuery } from "./card-invoice-queries.js";
import { InvoiceOrderIdsReader } from "../../domain/ports/invoice-order-links.js";
import { ChorusStandings } from "../../../../invoicing/channels/readings/index.js";
import { AccountedOrderNotFoundError } from "../../domain/errors/accounted-order-errors.js";
import { OrderNumbersReader } from "../../domain/ports/order-numbers.reader.js";

/**
 * La facture et les avoirs d'une commande (lot E5c).
 *
 * @throws {AccountedOrderNotFoundError} aucune pièce, et aucune commande à cet identifiant.
 */
@QueryHandler(ListOrderInvoicesQuery)
export class ListOrderInvoicesHandler implements IQueryHandler<
  ListOrderInvoicesQuery,
  OrderInvoicesView
> {
  constructor(
    private readonly invoices: OrderInvoicesReader,
    private readonly periods: InvoicePeriodsReader,
    private readonly chorus: ChorusStandings,
    private readonly orderIds: InvoiceOrderIdsReader,
    private readonly orders: OrderNumbersReader,
  ) {}

  async execute(query: ListOrderInvoicesQuery): Promise<OrderInvoicesView> {
    const view = await orderInvoicesOf(
      {
        invoices: this.invoices,
        periods: this.periods,
        chorus: this.chorus,
        orderIds: this.orderIds,
      },
      query.orderId,
    );
    if (view.invoices.length === 0 && (await this.orders.numberOf(query.orderId)) === null) {
      throw new AccountedOrderNotFoundError(query.orderId);
    }
    return view;
  }
}
