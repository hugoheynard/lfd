import type { BillingFollow } from "../../../domain/ports/statement-billing.reader.js";
import { billedPayerOf } from "../../../domain/services/billed-payer.js";
import type { InvoicingCalendar } from "../../../domain/services/invoicing-calendar.js";
import { parisDay } from "../../../domain/services/pending-order-cycle.js";
import type { OfferedOrder } from "../ports/offered-orders.reader.js";

/** Une offerte rangée sous le payeur de son client. */
export interface OfferedAtClosure {
  readonly order: OfferedOrder;
  readonly payerId: string;
}

/**
 * **Les offertes d'une clôture** (plan `plan-commandes-a-zero-et-offertes.md`,
 * § 2.6) : celles dont le payeur clôt à `closesAt` et dont le jour de remise
 * tombe dans sa période, `[début, clôture[`. Sans la reprise des bons en
 * retard de l'émission : une offerte n'est jamais facturée, rien n'est à
 * rattraper.
 *
 * Pur.
 */
export function offeredOrdersAt(
  orders: readonly OfferedOrder[],
  follows: readonly BillingFollow[],
  calendar: InvoicingCalendar,
  closesAt: Date,
): readonly OfferedAtClosure[] {
  return orders.flatMap((order) => {
    const payerId = billedPayerOf(order, follows);
    if (!calendar.closesFor(payerId, closesAt)) {
      return [];
    }
    const period = calendar.payerPeriodOf(payerId, closesAt);
    const inPeriod =
      order.receivedOn >= parisDay(period.startsAt) && order.receivedOn < parisDay(closesAt);
    return inPeriod ? [{ order, payerId }] : [];
  });
}
