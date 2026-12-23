import type { FrozenInvoiceOrder } from "../../../../domain/services/invoice-dossier.types.js";
import {
  PastRetailSaleCancelledError,
  PastRetailSaleForProOrderError,
  PastRetailSaleFullyRefundedError,
  PastRetailSaleMoneyMismatchError,
  PastRetailSaleNotDeducibleError,
  PastRetailSaleNothingDeliveredError,
  PastRetailSaleNotPaidOnlineError,
  PastRetailSaleRefundPendingError,
  PastRetailSaleUnpaidError,
  PastRetailSaleUnsettledError,
} from "../../errors/past-retail-sale-errors.js";
import { retailMoney, retailOrder } from "../../../application/__tests__/retail-sale-doubles.js";
import { assertPaidForDelivery, deducedAmountsOf, settledBillingOf } from "../past-retail-sale.js";
import type { RetailOrder, RetailOrderBilling } from "../retail-order.js";

const BILLING: RetailOrderBilling = {
  totalCents: 836,
  vatShares: [
    { rate: 10, amountCents: 31 },
    { rate: 20, amountCents: 83 },
  ],
  settledOn: "2026-10-05",
};

/** Un chou à 3,06 € HT et un jus à 4,16 € HT : 0,31 € et 0,83 € de TVA, calculés. */
function frozen(over: Partial<FrozenInvoiceOrder> = {}): FrozenInvoiceOrder {
  const line = {
    productNameSnapshot: "Article",
    quantity: 1,
    saleUnit: "piece",
  } as const;
  return {
    reference: "ORD-1",
    createdAt: new Date("2026-10-04T09:00:00.000Z"),
    requestedDeliveryDate: null,
    lines: [
      {
        ...line,
        sku: "CHOU",
        unitPriceMillicents: 306_000,
        vatRate: "10.00",
        lineTotalCents: 306,
      },
      { ...line, sku: "JUS", unitPriceMillicents: 416_000, vatRate: "20.00", lineTotalCents: 416 },
    ],
    discountCents: 0,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    deliveryVatMode: null,
    lateFeeCents: 0,
    lateFeeVatRate: null,
    vatShares: [...(BILLING.vatShares ?? [])],
    vatCents: 114,
    totalCents: 836,
    ...over,
  };
}

describe("une commande qui n'est pas une vente à reprendre à la main", () => {
  const billing = retailOrder().billing;
  it.each<[string, Partial<RetailOrder>, new (orderNumber: string) => Error]>([
    ["d'un pro", { clientele: "pro" }, PastRetailSaleForProOrderError],
    ["annulée", { cancelled: true }, PastRetailSaleCancelledError],
    ["réglée à la caisse", { regime: "shop_till" }, PastRetailSaleNotPaidOnlineError],
    ["pas payée", { regime: "due", paidAt: null }, PastRetailSaleUnpaidError],
    ["pas soldée", { billing: null }, PastRetailSaleUnsettledError],
    [
      "livrée de rien",
      { billing: billing === null ? null : { ...billing, totalCents: 0 } },
      PastRetailSaleNothingDeliveredError,
    ],
  ])("%s : refusée par son nom", (_label, over, refusal) => {
    expect(() => settledBillingOf(retailOrder(over))).toThrow(refusal);
    expect(() => settledBillingOf(retailOrder(over))).toThrow(/ORD-1/u);
  });

  it("soldée : rend son solde", () => {
    expect(settledBillingOf(retailOrder())).toEqual(billing);
  });
});

describe("l'argent d'une vente passée", () => {
  const order = { orderNumber: "ORD-1" };
  const billing = { totalCents: 2_100, vatShares: null, settledOn: "2026-10-05" };

  it("ne promet jamais que la vente s'enregistrera seule", () => {
    const pending = () =>
      assertPaidForDelivery(order, billing, retailMoney({ adjustmentPending: true }));
    expect(pending).toThrow(PastRetailSaleRefundPendingError);
    expect(pending).toThrow(/ne s'enregistrera pas seule/u);
    const short = () => assertPaidForDelivery(order, billing, retailMoney({ chargedCents: 2_000 }));
    expect(short).toThrow(PastRetailSaleMoneyMismatchError);
    expect(short).toThrow(/20,00 €.*21,00 €.*ne s'enregistrera pas seule/u);
  });

  it("refuse une commande remboursée en totalité, accepte un remboursement partiel", () => {
    expect(() =>
      assertPaidForDelivery(order, billing, retailMoney({ refundedCents: 2_100 })),
    ).toThrow(PastRetailSaleFullyRefundedError);
    expect(() =>
      assertPaidForDelivery(order, billing, retailMoney({ refundedCents: 500 })),
    ).not.toThrow();
  });
});

describe("les montants par taux déduits de ce que la commande a figé", () => {
  it("le HT et la TVA de chaque taux, quand ils font le solde au centime", () => {
    expect(deducedAmountsOf("ORD-1", frozen(), BILLING).rates).toEqual([
      { rate: 10, htCents: 306, vatCents: 31, ttcCents: 337 },
      { rate: 20, htCents: 416, vatCents: 83, ttcCents: 499 },
    ]);
  });

  it("refuse un centime d'écart sur le total, ou d'un taux à l'autre", () => {
    const refused = (order: FrozenInvoiceOrder, billing: RetailOrderBilling) =>
      expect(() => deducedAmountsOf("ORD-1", order, billing)).toThrow(
        PastRetailSaleNotDeducibleError,
      );
    refused(frozen(), { ...BILLING, totalCents: 837 });
    refused(frozen(), {
      ...BILLING,
      vatShares: [
        { rate: 10, amountCents: 32 },
        { rate: 20, amountCents: 82 },
      ],
    });
  });

  it("refuse sans TVA par taux au solde, et un bon qui ne se recompose pas", () => {
    expect(() => deducedAmountsOf("ORD-1", frozen(), { ...BILLING, vatShares: null })).toThrow(
      PastRetailSaleNotDeducibleError,
    );
    expect(() => deducedAmountsOf("ORD-1", frozen({ totalCents: 900 }), BILLING)).toThrow(
      PastRetailSaleNotDeducibleError,
    );
  });
});
