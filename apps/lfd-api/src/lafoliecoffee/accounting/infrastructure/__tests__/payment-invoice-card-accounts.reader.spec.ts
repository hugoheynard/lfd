import {
  type CardPaymentLine,
  type CardSettlementPosition,
  CardSettlementReader,
  type SubjectCardRefundRequests,
  type SubjectCardRefunds,
  type SucceededCardRefund,
} from "../../../../payment/channels/requests/index.js";
import type { CardSubject } from "../../../../payment/channels/subjects/index.js";
import { InvoiceOrderIdsReader } from "../../domain/ports/invoice-order-links.js";
import { PaymentInvoiceCardAccountsReader } from "../payment-invoice-card-accounts.reader.js";

type Paid = readonly [account: string, state: CardPaymentLine["state"]];

class Orders extends InvoiceOrderIdsReader {
  constructor(private readonly byInvoice: ReadonlyMap<string, readonly string[]>) {
    super();
  }

  orderIdsOf(ids: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    return Promise.resolve(new Map([...this.byInvoice].filter(([id]) => ids.includes(id))));
  }
}

/** Les paiements de chaque commande ; chaque lot demandé est retenu. */
class Cards extends CardSettlementReader {
  readonly asked: string[][] = [];

  constructor(private readonly byOrder: ReadonlyMap<string, readonly Paid[]>) {
    super();
  }

  positionOf(subjects: readonly CardSubject[]): Promise<readonly CardSettlementPosition[]> {
    this.asked.push(subjects.map(({ id }) => id));
    return Promise.resolve(
      subjects.map((subject) => ({
        subject,
        chargedCents: 0,
        refundedCents: 0,
        refundedByNature: { return: 0, adjustment: 0, unattributed: 0 },
        inFlightByForm: { remainder: 0, amount: 0, unattributed: 0 },
        payments: (this.byOrder.get(subject.id) ?? []).map(([account, state], rank) => ({
          paymentId: `${subject.id}_${String(rank)}`,
          account,
          providerRef: null,
          role: "first",
          state,
          amountCents: 100,
          paidAt: null,
        })),
        openRequests: [],
      })),
    );
  }

  succeededRefundsOf(): Promise<readonly SucceededCardRefund[]> {
    return Promise.resolve([]);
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

describe("PaymentInvoiceCardAccountsReader — le compte réel d'une facture carte", () => {
  it("réunit en une lecture les comptes encaissés, et tait une facture sans paiement connu", async () => {
    const cards = new Cards(
      new Map<string, readonly Paid[]>([
        [
          "o_1",
          [
            ["lfc-caisse-epargne", "failed"],
            ["lfc-stripe", "paid"],
          ],
        ],
        ["o_2", [["lfc-caisse-epargne", "paid"]]],
        ["o_3", [["lfc-stripe", "paid"]]],
      ]),
    );
    const orders = new Orders(
      new Map([
        ["grouped", ["o_1", "o_2", "o_3"]],
        ["single", ["o_3"]],
        ["unknown", ["o_4"]],
      ]),
    );

    const accounts = await new PaymentInvoiceCardAccountsReader(orders, cards).accountsOf([
      "grouped",
      "single",
      "unknown",
    ]);

    expect([...accounts]).toEqual([
      ["grouped", ["lfc-stripe", "lfc-caisse-epargne"]],
      ["single", ["lfc-stripe"]],
    ]);
    expect(cards.asked).toEqual([["o_1", "o_2", "o_3", "o_4"]]);
  });

  it("ne demande rien sans facture carte", async () => {
    const cards = new Cards(new Map());
    await new PaymentInvoiceCardAccountsReader(new Orders(new Map()), cards).accountsOf([]);
    expect(cards.asked).toEqual([]);
  });
});
