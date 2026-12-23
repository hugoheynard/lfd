import { Injectable } from "@nestjs/common";

import { CardSettlementReader } from "../../../../payment/channels/requests/index.js";
import { orderCardSubject } from "../../../orders/application/services/order-card-subject.js";
import { cardOrderMoneyOf } from "../../infrastructure/card-order-money.js";
import { RefundPaymentUnknownError } from "../domain/errors/retail-sale-errors.js";
import { RetailOrderMoneyReader } from "../domain/ports/retail-order.reader.js";
import type { RetailOrderMoney } from "../domain/services/retail-order.js";

/**
 * L'argent de la commande, lu au canal du bloc `payment` : ses paiements, ses
 * remboursements réussis, et le compte de chacun — celui d'un remboursement est
 * celui du paiement qu'il rend.
 */
@Injectable()
export class CardRetailOrderMoneyReader extends RetailOrderMoneyReader {
  constructor(private readonly cards: CardSettlementReader) {
    super();
  }

  async moneyOf(orderId: string): Promise<RetailOrderMoney> {
    const subject = orderCardSubject(orderId);
    // L'une après l'autre : sous une unité de travail, elles partagent le
    // client de la transaction.
    const [position] = await this.cards.positionOf([subject]);
    const refunds = await this.cards.succeededRefundsOf(subject);
    const payments = position?.payments ?? [];
    const accountOf = new Map(payments.map((payment) => [payment.paymentId, payment.account]));
    return {
      ...cardOrderMoneyOf(position),
      paymentAccounts: payments
        .filter((payment) => payment.state === "paid")
        .map((payment) => payment.account),
      refunds: refunds.map((refund) => {
        const paymentAccount = accountOf.get(refund.paymentId);
        if (paymentAccount === undefined) {
          throw new RefundPaymentUnknownError(refund.refundId);
        }
        return {
          refundId: refund.refundId,
          amountCents: refund.amountCents,
          adjustment: refund.nature === "adjustment",
          paymentAccount,
        };
      }),
    };
  }
}
