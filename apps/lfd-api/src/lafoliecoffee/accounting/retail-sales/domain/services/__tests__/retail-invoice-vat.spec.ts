import type { InvoiceVatCategory } from "@lfd/money";

import { simulateInvoiceDossier } from "../../../../domain/services/invoice-dossier.js";
import { RetailSaleAmounts } from "../../value-objects/retail-sale-amounts.js";
import { retailInvoiceVat, vatBreakdownOfSale } from "../retail-invoice-vat.js";
import {
  BREAD,
  JUICE,
  PASTRY,
  soldScene,
  type SoldNote,
  type SoldScene,
} from "./retail-invoice.fixture.js";

const baseOf = (category: InvoiceVatCategory): number =>
  category.goodsHtCents -
  category.allowances.reduce((sum, part) => sum + part.amountCents, 0) +
  category.charges.reduce((sum, part) => sum + part.amountCents, 0);

function computedOf({ candidate }: SoldScene) {
  return simulateInvoiceDossier([candidate.frozen]).invoice.vat;
}

/** Les montants sont ceux de la vente, et chaque taux se recompose de ses termes. */
function expectSale(scene: SoldScene): void {
  const { amounts } = scene.sale.toState();
  const computed = computedOf(scene);
  const vat = retailInvoiceVat(amounts, computed);
  if (vat === null) {
    throw new Error("la ventilation ne se règle pas");
  }
  expect(vat.totalCents).toBe(amounts.ttcCents);
  for (const category of vat.categories) {
    const sold = amounts.rates.find((part) => part.rate === category.rate);
    expect(category.taxableBaseCents).toBe(sold?.htCents ?? 0);
    expect(category.vatCents).toBe(sold?.vatCents ?? 0);
    expect(baseOf(category)).toBe(category.taxableBaseCents);
    const parts = [...category.allowances, ...category.charges];
    expect(parts.every((part) => part.amountCents >= 0)).toBe(true);
  }
  // Chaque remise et chaque frais garde son total : c'est lui qui s'imprime.
  expect([vat.allowancesCents, vat.chargesCents]).toEqual([
    computed.allowancesCents,
    computed.chargesCents,
  ]);
}

describe("retailInvoiceVat", () => {
  it("un taux : 21,00 € font 19,90 € et 1,10 €, là où le calcul de la facture dirait 1,09 €", () => {
    const scene = soldScene({ lines: [BREAD] });
    expect(computedOf(scene).vatCents).toBe(109);
    const vat = retailInvoiceVat(scene.sale.toState().amounts, computedOf(scene));
    expect([vat?.taxableBaseCents, vat?.vatCents, vat?.totalCents]).toEqual([1_990, 110, 2_100]);
  });

  it("trois taux, remise, bon et port : HT et TVA de la vente, taux par taux", () => {
    expectSale(
      soldScene({
        lines: [BREAD, PASTRY, JUICE],
        pickupDiscount: { mode: "percent", bp: 700 },
        voucherCents: 500,
        deliveryFee: { adjustment: { mode: "amount", cents: 490 }, vatMode: "followsGoods" },
      }),
    );
  });

  it("tient sur un balayage de paniers, d'un ou deux bons", () => {
    for (let seed = 1; seed <= 600; seed += 1) {
      // Le mode de TVA du port est celui de la commande : le même sur ses bons.
      const vatMode = seed % 2 === 0 ? "standard" : "followsGoods";
      const notes = [noteOf(seed, vatMode), noteOf(seed * 7 + 3, vatMode)];
      expectSale(soldScene(...(seed % 3 === 0 ? notes : notes.slice(0, 1))));
    }
  });

  it("refuse un détail qui ne fait pas la vente, ou un taux qu'il n'a pas", () => {
    const computed = computedOf(soldScene({ lines: [BREAD] }));
    const other = (rate: number, htCents: number) =>
      RetailSaleAmounts.of([{ rate, htCents, vatCents: 110, ttcCents: htCents + 110 }]);
    expect(retailInvoiceVat(other(5.5, 1_989), computed)).toBeNull();
    expect(retailInvoiceVat(other(10, 1_990), computed)).toBeNull();
  });

  it("refuse un écart qu'aucun terme ne peut porter", () => {
    const computed = computedOf(soldScene({ lines: [BREAD, JUICE] }));
    const shifted = RetailSaleAmounts.of([
      { rate: 5.5, htCents: 1_991, vatCents: 109, ttcCents: 2_100 },
      { rate: 20, htCents: 414, vatCents: 85, ttcCents: 499 },
    ]);
    expect(shifted.htCents).toBe(computed.taxableBaseCents);
    expect(retailInvoiceVat(shifted, computed)).toBeNull();
  });
});

describe("vatBreakdownOfSale", () => {
  it("rend un mouvement sans remise ni frais, à ses montants exacts", () => {
    const { amounts } = soldScene({ lines: [BREAD, JUICE] }).sale.toState();
    const part = amounts.shareOf(1_001);
    if (part === null) {
      throw new Error("un remboursement partiel a une part");
    }
    const vat = vatBreakdownOfSale(part);
    expect(vat.totalCents).toBe(1_001);
    expect(vat.categories.map((one) => [one.rate, one.taxableBaseCents, one.vatCents])).toEqual(
      part.rates.map((one) => [one.rate, one.htCents, one.vatCents]),
    );
  });
});

/** Un panier déterminé par sa graine : articles, remise, bon et port varient. */
function noteOf(seed: number, vatMode: "standard" | "followsGoods"): SoldNote {
  const pick = (salt: number, count: number): number => (seed * 31 + salt * 17) % count;
  const lines = [BREAD, PASTRY, JUICE]
    .filter((_, index) => index === pick(1, 3) || pick(index + 2, 2) === 0)
    .map((line, index) => ({
      ...line,
      unitMillicents: line.unitMillicents + pick(index + 5, 997) * 1_013,
      quantity: 1 + pick(index + 9, 6),
      discountEligible: pick(index + 13, 4) !== 0,
    }));
  return {
    lines,
    ...(pick(20, 2) === 0
      ? { pickupDiscount: { mode: "percent" as const, bp: 100 + pick(21, 19) * 100 } }
      : {}),
    ...(pick(22, 3) === 0 ? { voucherCents: 100 + pick(23, 300) } : {}),
    ...(pick(24, 3) === 0
      ? {
          deliveryFee: {
            adjustment: { mode: "amount" as const, cents: 100 + pick(25, 900) },
            vatMode,
          },
        }
      : {}),
  };
}
