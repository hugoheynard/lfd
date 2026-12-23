import {
  composeTtcOrder,
  pieces,
  type TtcOrderComposition,
  type TtcOrderDeliveryFee,
  type TtcOrderInput,
} from "@lfd/money";

import type { CardInvoiceCandidate } from "../../../../domain/services/card-invoicing.js";
import type { FrozenInvoiceOrder } from "../../../../domain/services/invoice-dossier.types.js";
import { RetailSale } from "../../entities/retail-sale.js";
import { RetailSaleAmounts } from "../../value-objects/retail-sale-amounts.js";

/**
 * Des ventes à des particuliers bâties par la VRAIE composition TTC : ce que la
 * commande fige, puis ce que la facture relit. Les dates ne sont comparées
 * qu'entre elles.
 */
export const DAY = "2026-12-22";
export const PAID_AT = new Date("2026-12-22T09:00:00.000Z");

/** Un article, par son étiquette HT en millicentimes. */
export interface SoldLine {
  readonly sku: string;
  readonly unitMillicents: number;
  readonly vatRate: number;
  readonly quantity: number;
  readonly discountEligible?: boolean;
}

/** Le pain à 21,00 € TTC, le chou à 3,37 €, le jus à 4,99 €. */
export const BREAD: SoldLine = {
  sku: "PAIN",
  unitMillicents: 1_990_521,
  vatRate: 5.5,
  quantity: 1,
};
export const PASTRY: SoldLine = {
  sku: "CHOU",
  unitMillicents: 306_364,
  vatRate: 10,
  quantity: 1,
};
export const JUICE: SoldLine = { sku: "JUS", unitMillicents: 415_833, vatRate: 20, quantity: 1 };

/** Un envoi : ses articles, et ce qui en modifie le prix. */
export interface SoldNote extends Omit<TtcOrderInput, "lines" | "basketDiscounts"> {
  readonly lines: readonly SoldLine[];
}

export interface SoldScene {
  readonly sale: RetailSale;
  readonly candidate: CardInvoiceCandidate;
}

/** La vente d'une commande remise en un ou plusieurs bons, et ce que la facture relit. */
export function soldScene(...notes: readonly SoldNote[]): SoldScene {
  const composed = notes.map(composedNote);
  const amounts = RetailSaleAmounts.sumOf(
    composed.map((one) =>
      one.byRate.map(({ vatRate, htCents, vatCents, ttcCents }) => ({
        rate: vatRate,
        htCents,
        vatCents,
        ttcCents,
      })),
    ),
  );
  return {
    sale: RetailSale.record({
      id: "sale_1",
      orderId: "ord_1",
      orderNumber: "ORD-1",
      legalEntityId: "le_1",
      settledOn: DAY,
      amounts,
      paymentAccounts: ["lfc-stripe"],
      recordedAt: PAID_AT,
      billable: {
        totalCents: amounts.ttcCents,
        vatShares: amounts.rates.map((part) => ({ rate: part.rate, amountCents: part.vatCents })),
      },
      refunds: [],
    }),
    candidate: candidateOf(frozenOf(notes, composed), notes.length, amounts.ttcCents),
  };
}

function composedNote({ lines, ...adjustments }: SoldNote): TtcOrderComposition {
  return composeTtcOrder({
    ...adjustments,
    lines: lines.map((line) => ({
      unitMillicents: line.unitMillicents,
      quantity: pieces(line.quantity),
      vatRate: line.vatRate,
      discountEligible: line.discountEligible,
    })),
  });
}

function frozenOf(
  notes: readonly SoldNote[],
  composed: readonly TtcOrderComposition[],
): FrozenInvoiceOrder {
  const sum = (pick: (one: TtcOrderComposition) => number): number =>
    composed.reduce((total, one) => total + pick(one), 0);
  return {
    reference: "ORD-1",
    createdAt: PAID_AT,
    requestedDeliveryDate: DAY,
    lines: notes.flatMap((note, rank) =>
      note.lines.map((line, index) => ({
        sku: line.sku,
        productNameSnapshot: `Produit ${line.sku}`,
        unitPriceMillicents: line.unitMillicents,
        vatRate: line.vatRate.toFixed(2),
        quantity: line.quantity,
        saleUnit: "piece" as const,
        lineTotalCents: composed[rank]?.lines[index]?.htCents ?? 0,
        pickupDiscountEligible: line.discountEligible ?? true,
      })),
    ),
    discountCents: sum((one) => one.pickupDiscount.htCents),
    voucherDiscountCents: sum((one) => one.voucher.htCents),
    deliveryFeeCents: sum((one) => one.deliveryFee.htCents),
    deliveryVatMode: modeOf(notes[0]?.deliveryFee),
    lateFeeCents: 0,
    lateFeeVatRate: null,
    vatShares: null,
    vatCents: sum((one) => one.total.vatCents),
    totalCents: sum((one) => one.total.ttcCents),
  };
}

function modeOf(fee: TtcOrderDeliveryFee | undefined): FrozenInvoiceOrder["deliveryVatMode"] {
  return fee?.vatMode === "followsGoods" ? "follows_goods" : "standard";
}

function candidateOf(
  frozen: FrozenInvoiceOrder,
  noteCount: number,
  ttcCents: number,
): CardInvoiceCandidate {
  return {
    orderId: "ord_1",
    orderNumber: "ORD-1",
    companyId: null,
    billedCompanyId: null,
    placedAt: PAID_AT,
    clientele: "public",
    cancelled: false,
    paymentStatus: "paid",
    totalCents: ttcCents,
    billableCents: ttcCents,
    paidAt: PAID_AT,
    handedOverAt: PAID_AT,
    receivedOn: DAY,
    settledOn: DAY,
    invoiced: false,
    chargedCents: ttcCents,
    refundedCents: 0,
    adjustmentRefundedCents: 0,
    adjustmentPending: false,
    adjustmentStopped: false,
    follows: [],
    frozen,
    deliveryNoteNumbers: Array.from({ length: noteCount }, (_, rank) => `BL-1-${String(rank + 1)}`),
  };
}
