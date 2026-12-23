import type { PrintableIdentityView } from "../../../../../../legal-entities/channels/readings/index.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import type { OrderRateAmounts } from "../../../../../orders/domain/value-objects/order-rate-amounts.js";
import { RetailSale, type SaleRefund } from "../../entities/retail-sale.js";
import { RetailSaleAmounts } from "../../value-objects/retail-sale-amounts.js";
import type { DeliveredLine, DeliveredPaper } from "../retail-receipt.js";

/** Des ventes et des papiers du livré ; instants figés, jamais comparés à l'horloge. */

export const RECORDED_AT = new Date("2026-12-22T10:00:00.000Z");
export const ACCOUNT = "lfc-stripe";

export const SELLER: PrintableIdentityView = {
  id: "le_1",
  name: "La Folie Douce",
  legalForm: "SAS",
  siren: "552100554",
  vatNumber: "FR89552100554",
  rcs: "Chambéry",
  shareCapitalCents: 1_000_000,
  addressLines: ["12 rue du Fournil", "73000 Chambéry", "FR"],
  archived: false,
};

export const BREAD_RATE: OrderRateAmounts = {
  rate: 5.5,
  htCents: 1_990,
  vatCents: 110,
  ttcCents: 2_100,
};

export function sale(rates: readonly OrderRateAmounts[] = [BREAD_RATE]): RetailSale {
  const amounts = RetailSaleAmounts.of(rates);
  return RetailSale.record({
    id: "sale_1",
    orderId: "ord_1",
    orderNumber: "ORD-1",
    legalEntityId: SELLER.id,
    settledOn: "2026-12-22",
    amounts,
    billable: {
      totalCents: amounts.ttcCents,
      vatShares: rates.map((part) => ({ rate: part.rate, amountCents: part.vatCents })),
    },
    paymentAccounts: [ACCOUNT],
    refunds: [],
    recordedAt: RECORDED_AT,
  });
}

/** Les remboursements réussis à cet instant ; un absent est annulé. */
export function follow(target: RetailSale, at: string, ...refunds: readonly [string, number][]) {
  const ids = new FixedIdGenerator(`mv_${at}`);
  const succeeded = refunds.map(([refundId, amountCents]): SaleRefund => ({
    refundId,
    amountCents,
    adjustment: false,
    paymentAccount: ACCOUNT,
  }));
  target.followRefunds(succeeded, target.toState().amounts.ttcCents, {
    nextId: () => ids.next(),
    at: new Date(at),
  });
}

export function line(over: Partial<DeliveredLine> = {}): DeliveredLine {
  return {
    sku: "PAIN",
    productName: "Pain de campagne",
    quantity: 1,
    unitPriceTtcCents: 2_100,
    lineTotalTtcCents: 2_100,
    unitPriceMillicents: 1_990_000,
    lineTotalCents: 1_990,
    ...over,
  };
}

/** Un papier du livré : ses lignes, et ses gestes en TTC. */
export function paper(
  lines: readonly DeliveredLine[] = [line()],
  gestures: Partial<NonNullable<DeliveredPaper["money"]["ttcTerms"]>> = {},
): DeliveredPaper {
  return {
    variant: "public",
    fulfillment: { method: "pickup", address: null, pickupLabel: "Le Labo" },
    lines,
    money: {
      subtotalCents: 0,
      discountCents: 0,
      discountAdjustment: null,
      voucherDiscountCents: 0,
      deliveryFeeCents: 0,
      lateFeeCents: 0,
      pretaxCents: 0,
      vatCents: 0,
      vatShares: null,
      totalCents: 0,
      currency: "EUR",
      settlement: "paid",
      ttcTerms: { discountCents: 0, voucherCents: 0, deliveryFeeCents: 0, ...gestures },
    },
  };
}
