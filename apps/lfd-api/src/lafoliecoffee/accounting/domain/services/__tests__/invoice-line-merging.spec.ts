import { invoiceVatBreakdown, lineTotalCents, saleQuantity, type SaleUnit } from "@lfd/money";

import { mergeInvoiceLines } from "../invoice-line-merging.js";
import { aggregateInvoiceLines } from "../invoice-lines.js";
import type {
  FrozenInvoiceLine,
  FrozenInvoiceOrder,
  InvoiceLine,
} from "../invoice-dossier.types.js";

/**
 * Les lignes imprimées : regroupées, sans toucher à un seul total. Les jours
 * ne sont comparés qu'entre eux ; les instants partent de l'époque Unix.
 */

const PROMO = { grossUnitPriceMillicents: 300_000, labels: ["Printemps"] };

function lineOf(
  over: Partial<FrozenInvoiceLine> & { readonly quantity: number },
): FrozenInvoiceLine {
  const base = {
    sku: "GRANDE-FOLIE",
    productNameSnapshot: "La Grande Folie",
    unitPriceMillicents: 211_400,
    vatRate: "5.50",
    saleUnit: "piece" as SaleUnit,
    ...over,
  };
  return {
    lineTotalCents: lineTotalCents(
      base.unitPriceMillicents,
      saleQuantity(base.quantity, base.saleUnit),
    ),
    ...base,
  };
}

function bon(index: number, lines: readonly FrozenInvoiceLine[]): FrozenInvoiceOrder {
  return {
    reference: `ORD-${String(index)}`,
    createdAt: new Date(index * 60_000),
    requestedDeliveryDate: `2026-12-${String((index % 28) + 1).padStart(2, "0")}`,
    lines,
    discountCents: 0,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    deliveryVatMode: null,
    lateFeeCents: 0,
    lateFeeVatRate: null,
    vatShares: null,
    vatCents: 0,
    totalCents: 0,
  };
}

function vatOf(lines: readonly InvoiceLine[]) {
  return invoiceVatBreakdown({
    goods: lines.map((line) => ({ htCents: line.amountCents, vatRate: line.vatRate })),
    allowances: [],
    charges: [],
  });
}

describe("mergeInvoiceLines", () => {
  /** Régression : quinze lignes du même pain sur une facture, pour deux centimes d'arrondi. */
  it("quinze bons du même article font une ligne, au prix des bons, l'écart à part", () => {
    const quantities = [7, 7, 5, 10, 10, 10, 5, 5, 6, 6, 6, 8, 6, 5, 6];
    const split = aggregateInvoiceLines(
      quantities.map((q, i) => bon(i, [lineOf({ quantity: q })])),
    );

    expect(split).toHaveLength(15);
    expect(mergeInvoiceLines(split)).toEqual([
      expect.objectContaining({
        quantityThousandths: 102_000,
        unitPriceMillicents: 211_400,
        amountCents: 21_561,
        roundingCents: -2,
        firstDeliveryDate: "2026-12-01",
        lastDeliveryDate: "2026-12-15",
      }),
    ]);
  });

  it("une ligne déjà juste, ou seule de son prix, ne change pas", () => {
    const lines = aggregateInvoiceLines([
      bon(1, [lineOf({ quantity: 5, unitPriceMillicents: 100_000 })]),
      bon(2, [lineOf({ quantity: 3, unitPriceMillicents: 100_000 })]),
      bon(3, [lineOf({ quantity: 1 })]),
    ]);

    expect(mergeInvoiceLines(lines)).toEqual(lines);
  });

  it("un prix, un taux, une remise ou un complément différent garde sa ligne", () => {
    const variants: readonly Partial<FrozenInvoiceLine>[] = [
      {},
      { unitPriceMillicents: 211_500 },
      { vatRate: "10.00" },
      { priceDiscount: PROMO },
      { pickupDiscountEligible: false },
    ];
    const orders = Array.from({ length: 6 }, (_, i) =>
      bon(
        i,
        variants.map((variant) => lineOf({ quantity: 7, ...variant })),
      ),
    );
    const supplements = [10, 11].map((index) => ({
      ...bon(index, [lineOf({ quantity: 7 })]),
      supplementOf: { originReference: "ORD-1" },
    }));

    expect(mergeInvoiceLines(aggregateInvoiceLines([...orders, ...supplements]))).toHaveLength(
      variants.length + supplements.length,
    );
  });

  it("au-delà d'un centime par bon, ce n'est plus un arrondi : les lignes restent séparées", () => {
    const gap = (cents: number) =>
      [1, 2].map((i) =>
        bon(i, [
          lineOf({ quantity: 1, unitPriceMillicents: 100_000, lineTotalCents: 100 + cents }),
        ]),
      );

    expect(mergeInvoiceLines(aggregateInvoiceLines(gap(1)))).toHaveLength(1);
    expect(mergeInvoiceLines(aggregateInvoiceLines(gap(2)))).toHaveLength(2);
  });

  it("🔴 HT, TVA par taux et TTC sont identiques avant et après, quels que soient les bons", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const orders = Array.from({ length: 1 + (seed % 45) }, (_, i) =>
        bon(i, [
          lineOf({
            quantity: 1 + ((seed * 7 + i * 5) % 23),
            unitPriceMillicents: 80_001 + seed * 37,
          }),
          lineOf({
            sku: "SANDWICH",
            quantity: 1 + ((seed + i) % 4),
            unitPriceMillicents: 502_600 + seed,
            vatRate: "10.00",
          }),
          lineOf({
            sku: "GRAVLAX",
            quantity: 101 + ((seed * 13 + i * 31) % 900),
            unitPriceMillicents: 1_234_567,
            saleUnit: "weight",
          }),
          lineOf({
            sku: "PROMO",
            quantity: 1 + (i % 9),
            unitPriceMillicents: 81_840,
            vatRate: "20.00",
            priceDiscount: PROMO,
          }),
        ]),
      );
      const split = aggregateInvoiceLines(orders);
      const merged = mergeInvoiceLines(split);

      expect(merged).toHaveLength(4);
      expect(vatOf(merged)).toEqual(vatOf(split));
      expect(merged.every((l) => Math.abs(l.roundingCents ?? 0) <= orders.length)).toBe(true);
    }
  });
});
