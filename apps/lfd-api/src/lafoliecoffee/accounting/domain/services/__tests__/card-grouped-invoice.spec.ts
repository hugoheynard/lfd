import { invoiceVatBreakdown, type InvoiceVatBreakdown } from "@lfd/money";

import { groupedPaidOn, groupedRounding } from "../card-grouped-invoice.js";

/** La facture regroupée, sa partie pure (`plan-facture-carte-regroupee.md`, § 8.4, § 8.7). */

function goods(...lines: readonly (readonly [number, number])[]): InvoiceVatBreakdown {
  return invoiceVatBreakdown({
    goods: lines.map(([htCents, vatRate]) => ({ htCents, vatRate })),
    allowances: [],
    charges: [],
  });
}

describe("groupedRounding — l'arrondi (BT-114) de la facture regroupée", () => {
  it("trois commandes dont la TVA se somme sans écart : arrondi nul", () => {
    const order = goods([1_000, 5.5]);

    expect(groupedRounding(goods([3_000, 5.5]), [order, order, order])).toEqual({
      kind: "within",
      roundingCents: 0,
    });
  });

  it("la TVA du total arrondit au-dessus de la somme : arrondi négatif d'un centime", () => {
    // 1 008 c × 5,5 % = 55,44 → 55 c par commande ; 3 024 c × 5,5 % = 166,32 → 166 c.
    const order = goods([1_008, 5.5]);

    expect(groupedRounding(goods([3_024, 5.5]), [order, order, order])).toEqual({
      kind: "within",
      roundingCents: -1,
    });
  });

  it("la TVA du total arrondit au-dessous de la somme : arrondi positif", () => {
    // 10 c × 5,5 % = 0,55 → 1 c par commande ; 30 c × 5,5 % = 1,65 → 2 c sur le total.
    const order = goods([10, 5.5]);

    expect(groupedRounding(goods([30, 5.5]), [order, order, order])).toEqual({
      kind: "within",
      roundingCents: 1,
    });
  });

  it("au-delà d'un centime par commande et par taux : ce n'est plus un arrondi", () => {
    const order = goods([1_000, 5.5]);

    expect(groupedRounding(goods([3_000, 5.5], [100, 20]), [order, order])).toEqual({
      kind: "beyond",
      roundingCents: -1_175,
      boundCents: 4,
    });
  });

  it("la borne compte les taux distincts de toutes les commandes", () => {
    const first = goods([1_000, 5.5], [500, 20]);
    const second = goods([2_000, 5.5]);
    // Deux commandes, deux taux : 4 c admis ; un écart de 4 c passe, 5 c non.
    const exact = goods([3_000, 5.5], [500, 20]);
    const paid = first.totalCents + second.totalCents;

    expect(groupedRounding(exact, [first, second])).toEqual({ kind: "within", roundingCents: 0 });
    expect(groupedRounding({ ...exact, totalCents: paid + 4 }, [first, second])).toEqual({
      kind: "within",
      roundingCents: -4,
    });
    expect(groupedRounding({ ...exact, totalCents: paid + 5 }, [first, second])).toEqual({
      kind: "beyond",
      roundingCents: -5,
      boundCents: 4,
    });
  });
});

describe("groupedPaidOn — le jour de paiement de la facture regroupée", () => {
  it("le DERNIER jour de paiement des commandes", () => {
    expect(groupedPaidOn(["2026-10-05", "2026-10-07", "2026-10-06"], "2026-10-11")).toBe(
      "2026-10-07",
    );
  });

  it("jamais après l'émission", () => {
    expect(groupedPaidOn(["2026-10-05", "2026-10-12"], "2026-10-11")).toBe("2026-10-11");
  });
});
