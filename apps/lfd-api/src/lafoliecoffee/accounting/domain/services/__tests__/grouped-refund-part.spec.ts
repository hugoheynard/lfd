import { invoiceVatBreakdown, type InvoiceVatBreakdown } from "@lfd/money";

import { orderCreditablePart } from "../grouped-refund-part.js";

/** La part d'une commande dans sa facture regroupée, encore à créditer (§ 8.2). */

function goods(...lines: readonly (readonly [number, number])[]): InvoiceVatBreakdown {
  return invoiceVatBreakdown({
    goods: lines.map(([htCents, vatRate]) => ({ htCents, vatRate })),
    allowances: [],
    charges: [],
  });
}

describe("orderCreditablePart", () => {
  it("sans avoir : toute la ventilation de la commande, ce que sa carte a payé", () => {
    const order = goods([948, 5.5], [500, 20]);

    const part = orderCreditablePart(order, []);

    expect(part.totalCents).toBe(order.totalCents);
    expect(part.categories.map((c) => [c.rate, c.taxableBaseCents, c.vatCents])).toEqual([
      [5.5, 948, 52],
      [20, 500, 100],
    ]);
  });

  it("retire ses avoirs taux par taux, et oublie un taux soldé", () => {
    const order = goods([948, 5.5], [500, 20]);
    const credited = goods([500, 20]);

    const part = orderCreditablePart(order, [credited]);

    expect(part.categories.map((c) => c.rate)).toEqual([5.5]);
    expect(part.totalCents).toBe(1_000);
  });

  it("une commande entièrement créditée n'a plus de part", () => {
    const order = goods([948, 5.5]);

    expect(orderCreditablePart(order, [order]).totalCents).toBe(0);
  });
});
