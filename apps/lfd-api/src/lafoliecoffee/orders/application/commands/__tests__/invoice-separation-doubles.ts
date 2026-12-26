import { OrderInvoiceSeparation } from "../../../domain/entities/order-invoice-separation.js";
import {
  AccountOrderEngagementReader,
  type AccountEngagement,
} from "../../../domain/ports/account-order-engagement.js";
import { ExpectedInvoicePeriodReader } from "../../../domain/ports/expected-invoice-period.reader.js";
import type { OrderInvoiceSeparationReader } from "../../../domain/ports/order-invoice-separation.reader.js";
import { OrderInvoiceSeparationRepository } from "../../../domain/ports/order-invoice-separation.repository.js";
import {
  QuotedOrdersReader,
  type QuotedOrder,
} from "../../../domain/ports/quoted-orders.reader.js";

/** Les doubles de « Facturer à part », chacun héritant de son port. */

/** `ORD-1` et son complément, leurs marques en mémoire, et ce qui les a touchés. */
export class MemorySeparations
  extends OrderInvoiceSeparationRepository
  implements OrderInvoiceSeparationReader
{
  readonly marks = new Map<string, string | null>([
    ["o_1", null],
    ["s_1", null],
  ]);
  known = true;

  constructor(private readonly log: string[]) {
    super();
  }

  lock(orderId: string): Promise<OrderInvoiceSeparation | null> {
    this.log.push("lock");
    return this.find(orderId);
  }

  find(orderId: string): Promise<OrderInvoiceSeparation | null> {
    const own = this.marks.get("o_1") ?? null;
    return Promise.resolve(
      this.known
        ? OrderInvoiceSeparation.fromSnapshot({
            orderId,
            orderNumber: "ORD-1",
            placedByUserId: "usr_1",
            payerCompanyId: "co_1",
            cancelled: false,
            onAccount: true,
            supplementOf: null,
            separateOrder: own === null ? null : { orderId: own, orderNumber: "ORD-1" },
            relatives: [
              {
                orderId: "s_1",
                orderNumber: "ORD-2",
                leaderId: orderId,
                separateOrderId: this.marks.get("s_1") ?? null,
              },
            ],
          })
        : null,
    );
  }

  save(separation: OrderInvoiceSeparation): Promise<void> {
    this.log.push("save");
    separation.pendingMarks.forEach((mark, orderId) => this.marks.set(orderId, mark));
    return Promise.resolve();
  }
}

/** Ce que la comptabilité a pris ; libre par défaut. */
export class StandingEngagement extends AccountOrderEngagementReader {
  readonly of = new Map<string, AccountEngagement>();
  constructor(private readonly log: string[]) {
    super();
  }
  engagementOf(orderId: string): Promise<AccountEngagement | null> {
    this.log.push(`engagement:${orderId}`);
    return Promise.resolve(this.of.get(orderId) ?? { kind: "free" });
  }
}

/** Aucune commande dans un devis de période, sauf celles qu'on lui décrit. */
export class StandingQuotes extends QuotedOrdersReader {
  readonly of = new Map<string, QuotedOrder>();
  awaitingQuoteOf(orderId: string): Promise<QuotedOrder | null> {
    return Promise.resolve(this.of.get(orderId) ?? null);
  }
}

export class FixedPeriods extends ExpectedInvoicePeriodReader {
  constructor(private readonly label: string | null) {
    super();
  }
  periodLabelOf(): Promise<string | null> {
    return Promise.resolve(this.label);
  }
}
