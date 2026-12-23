import {
  type CardPaymentLine,
  type CardSettlementPosition,
  CardSettlementReader,
  type SubjectCardRefundRequests,
  type SubjectCardRefunds,
  type SucceededCardRefund,
} from "../../../../../payment/channels/requests/index.js";
import { orderCardSubject } from "../../../../orders/application/services/order-card-subject.js";
import { RefundPaymentUnknownError } from "../../domain/errors/retail-sale-errors.js";
import { CardRetailOrderMoneyReader } from "../card-retail-order-money.reader.js";

class FixedSettlement extends CardSettlementReader {
  constructor(
    private readonly payments: readonly CardPaymentLine[],
    private readonly refunds: readonly SucceededCardRefund[],
  ) {
    super();
  }

  positionOf(): Promise<readonly CardSettlementPosition[]> {
    return Promise.resolve([
      {
        subject: orderCardSubject("ord_1"),
        chargedCents: 2_100,
        refundedCents: 300,
        refundedByNature: { return: 0, adjustment: 300, unattributed: 0 },
        inFlightByForm: { remainder: 0, amount: 0, unattributed: 0 },
        payments: this.payments,
        openRequests: [],
      },
    ]);
  }

  succeededRefundsOf(): Promise<readonly SucceededCardRefund[]> {
    return Promise.resolve(this.refunds);
  }

  refundsOf(): Promise<readonly SubjectCardRefunds[]> {
    return Promise.resolve([]);
  }

  refundRequestsOf(): Promise<readonly SubjectCardRefundRequests[]> {
    return Promise.resolve([]);
  }

  remainderOf(): Promise<number> {
    return Promise.resolve(0);
  }
}

function payment(
  paymentId: string,
  account: string,
  state: CardPaymentLine["state"] = "paid",
): CardPaymentLine {
  return {
    paymentId,
    account,
    providerRef: null,
    role: "first",
    state,
    amountCents: 1_050,
    paidAt: null,
  };
}

function refund(paymentId: string): SucceededCardRefund {
  return {
    refundId: "re_1",
    paymentId,
    requestId: null,
    amountCents: 300,
    nature: "adjustment",
    source: "provider",
  };
}

describe("CardRetailOrderMoneyReader", () => {
  it("rend le compte des paiements réussis, et celui du paiement que chaque remboursement rend", async () => {
    const reader = new CardRetailOrderMoneyReader(
      new FixedSettlement(
        [payment("p_1", "lfc-stripe"), payment("p_2", "autre"), payment("p_3", "raté", "failed")],
        [refund("p_2")],
      ),
    );
    expect(await reader.moneyOf("ord_1")).toMatchObject({
      chargedCents: 2_100,
      adjustmentRefundedCents: 300,
      paymentAccounts: ["lfc-stripe", "autre"],
      refunds: [{ refundId: "re_1", amountCents: 300, adjustment: true, paymentAccount: "autre" }],
    });
  });

  it("lève sur un remboursement sans paiement connu : une panne, pas un cas métier", async () => {
    const reader = new CardRetailOrderMoneyReader(
      new FixedSettlement([payment("p_1", "lfc-stripe")], [refund("p_9")]),
    );
    await expect(reader.moneyOf("ord_1")).rejects.toThrow(RefundPaymentUnknownError);
  });
});
