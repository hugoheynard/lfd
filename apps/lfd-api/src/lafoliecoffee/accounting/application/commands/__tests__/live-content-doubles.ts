import { PeriodQuoteOrdersReader } from "../../../domain/ports/period-quote-orders.reader.js";
import type { InvoiceableOrder } from "../../../domain/services/monthly-invoicing.js";
import type { FakeMonthlyReader } from "./monthly-invoice-doubles.js";

/**
 * Les bons tels qu'ils se factureraient MAINTENANT : par défaut ceux de
 * `FakeMonthlyReader.orders` ; `changed` simule une correction du livré passée
 * entre la préparation et le verrou.
 */
export class CurrentContents extends PeriodQuoteOrdersReader {
  readonly changed = new Map<string, InvoiceableOrder>();
  /** Les bons relus, appel par appel : une lecture par groupe, jamais par bon. */
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly reader: FakeMonthlyReader) {
    super();
  }

  liveOrdersOf(orderIds: readonly string[]): Promise<readonly InvoiceableOrder[]> {
    this.asked.push([...orderIds]);
    return Promise.resolve(
      this.reader.orders
        .filter((order) => orderIds.includes(order.orderId))
        .map((order) => this.changed.get(order.orderId) ?? order),
    );
  }
}
