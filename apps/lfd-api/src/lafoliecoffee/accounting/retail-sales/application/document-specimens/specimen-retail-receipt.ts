import { addDays, instantToLocal } from "@lfd/contracts";

import { RetailSale } from "../../domain/entities/retail-sale.js";
import {
  type DeliveredPaper,
  type RetailReceipt,
  retailReceiptOf,
} from "../../domain/services/retail-receipt.js";
import { RetailSaleAmounts } from "../../domain/value-objects/retail-sale-amounts.js";

/**
 * **Les données d'exemple du reçu** — la planche des documents
 * (`documentation/comptabilite/planche-des-documents.md`).
 *
 * 🔴 Jamais persistées. La vente passe par `RetailSale.record` et le reçu par
 * `retailReceiptOf`, donc par leurs refus : un exemple dont les articles ne
 * feraient pas le total ne se rendrait pas. Trois taux, une remise, un bon de
 * fidélité, un port, et un remboursement partiel : tout ce qu'un reçu peut dire.
 */

const REFUND_CENTS = 500;
const SPECIMEN_ACCOUNT = "specimen-account";

const SELLER = {
  id: "specimen-entity",
  name: "EXEMPLE — La Folie Douce",
  legalForm: "SAS",
  siren: "999999999",
  vatNumber: "FR00999999999",
  rcs: "Exempleville",
  shareCapitalCents: 1_000_000,
  addressLines: ["EXEMPLE — 1 rue des Trois Ponts", "73150 Val d'Isère", "FR"],
  archived: false,
} as const;

/** 41,80 € d'articles, moins 4,18 € de remise et 5,00 € de bon, plus 5,00 € de port. */
const PAPER: DeliveredPaper = {
  variant: "public",
  fulfillment: { method: "delivery", address: null, pickupLabel: null },
  lines: [
    line("EXEMPLE-BAG", "Baguette tradition", 6, 130),
    line("EXEMPLE-CRO", "Croissant pur beurre", 8, 150),
    line("EXEMPLE-CAF", "Café filtre à emporter", 2, 350),
    line("EXEMPLE-TAS", "Tasse La Folie Coffee", 1, 1_500),
  ],
  money: {
    subtotalCents: 0,
    discountCents: 0,
    discountAdjustment: { mode: "percent", bp: 1_000 },
    discountLabel: {
      fr: "EXEMPLE — Offre de rentrée",
      en: "EXAMPLE — Back to school",
      it: "ESEMPIO — Offerta di rientro",
    },
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    lateFeeCents: 0,
    vatCents: 0,
    vatShares: null,
    pretaxCents: 0,
    totalCents: 0,
    currency: "EUR",
    settlement: "paid",
    ttcTerms: { discountCents: 418, voucherCents: 500, deliveryFeeCents: 500 },
  },
};

const AMOUNTS = RetailSaleAmounts.of([
  { rate: 5.5, htCents: 1_723, vatCents: 95, ttcCents: 1_818 },
  { rate: 10, htCents: 540, vatCents: 54, ttcCents: 594 },
  { rate: 20, htCents: 1_125, vatCents: 225, ttcCents: 1_350 },
]);

function line(
  sku: string,
  productName: string,
  quantity: number,
  ttcCents: number,
): DeliveredPaper["lines"][number] {
  return {
    sku,
    productName,
    quantity,
    unitPriceTtcCents: ttcCents,
    lineTotalTtcCents: quantity * ttcCents,
    // Le reçu d'exemple se lit en TTC : son HT, comme celui du papier, ne s'imprime pas.
    unitPriceMillicents: 0,
    lineTotalCents: 0,
  };
}

/** Le reçu d'exemple : livré la veille de `now`, remboursé en partie à `now`. */
export function specimenRetailReceipt(now: Date): RetailReceipt {
  const recorded = RetailSale.record({
    id: "specimen-sale",
    orderId: "specimen-order",
    orderNumber: "EXEMPLE-0001",
    legalEntityId: SELLER.id,
    settledOn: addDays(instantToLocal(now).day, -1),
    amounts: AMOUNTS,
    paymentAccounts: [SPECIMEN_ACCOUNT],
    recordedAt: now,
    billable: {
      totalCents: AMOUNTS.ttcCents,
      vatShares: AMOUNTS.rates.map((part) => ({ rate: part.rate, amountCents: part.vatCents })),
    },
    refunds: [],
  });
  recorded.followRefunds(
    [
      {
        refundId: "specimen-refund",
        amountCents: REFUND_CENTS,
        adjustment: false,
        paymentAccount: SPECIMEN_ACCOUNT,
      },
    ],
    AMOUNTS.ttcCents,
    { nextId: () => "specimen-movement", at: now },
  );
  return retailReceiptOf({ sale: recorded, seller: SELLER, method: "delivery", papers: [PAPER] });
}
