import { Injectable } from "@nestjs/common";

import { CardSettlementReader } from "../../../payment/channels/requests/index.js";
import { orderCardSubject } from "../../orders/application/services/order-card-subject.js";
import { InvoiceCardAccountsReader } from "../domain/ports/invoice-card-accounts.reader.js";
import { InvoiceOrderIdsReader } from "../domain/ports/invoice-order-links.js";

/**
 * Le compte se lit sur le paiement même, au canal du bloc `payment` ; la
 * facture n'en garde pas. Deux lectures pour tout le lot : les commandes des
 * factures, puis la position de ces commandes.
 */
@Injectable()
export class PaymentInvoiceCardAccountsReader extends InvoiceCardAccountsReader {
  constructor(
    private readonly orders: InvoiceOrderIdsReader,
    private readonly cards: CardSettlementReader,
  ) {
    super();
  }

  async accountsOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    if (invoiceIds.length === 0) {
      return new Map();
    }
    const ordersOf = await this.orders.orderIdsOf(invoiceIds);
    const orderIds = [...new Set([...ordersOf.values()].flat())];
    if (orderIds.length === 0) {
      return new Map();
    }
    const positions = await this.cards.positionOf(orderIds.map(orderCardSubject));
    const accountsByOrder = new Map(
      positions.map(({ subject, payments }) => [
        subject.id,
        payments.filter(({ state }) => state === "paid").map(({ account }) => account),
      ]),
    );
    return new Map(
      [...ordersOf].flatMap(([invoiceId, ids]) => {
        const accounts = [...new Set(ids.flatMap((id) => accountsByOrder.get(id) ?? []))];
        return accounts.length === 0 ? [] : [[invoiceId, accounts] as const];
      }),
    );
  }
}
