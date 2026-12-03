import { issueInput } from "../../../../../invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { guardedDossierInput } from "./guarded-fixtures.js";
import { facturXArithmeticViolations } from "../../../../../invoicing/documents/domain/services/facturx-arithmetic.js";
import { renderFacturXml } from "../../../../../invoicing/documents/domain/services/facturx-xml.js";
import { renderInvoicePdf } from "../../../../../invoicing/documents/domain/services/invoice-pdf.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import type { FrozenInvoiceOrder, InvoiceLine } from "../invoice-dossier.types.js";
import { invoiceFromDossier } from "../invoice-from-dossier.js";
import { TEST_FONTS } from "../../../../../invoicing/documents/domain/services/__tests__/invoice-fonts-fixture.js";
import { drawnUnicodeText } from "./pdf-objects.js";
import { frozenBon, goodsLine } from "./per-order-cycle-fixtures.js";

/**
 * **La facture d'un complément « article en plus »** (`le-pointage-et-les-rattrapages.md`) :
 * ses lignes vont à part, « Complément de CMD-1 » sous elles et en note de
 * ligne (BT-127). Nommer le complément ne change AUCUN montant. Les dates ne
 * sont comparées qu'entre elles.
 */

const RATE = 5.5;
const PHRASE = "Complément de CMD-1";

function origin(): FrozenInvoiceOrder {
  return {
    ...frozenBon({ reference: "CMD-1", lines: [goodsLine("CRO", RATE, 100)] }),
    createdAt: new Date(1_000),
  };
}

/** Deux croissants de plus, livrés avec l'origine. */
function supplement(named = true): FrozenInvoiceOrder {
  return {
    ...frozenBon({ reference: "CMD-2", lines: [goodsLine("CRO", RATE, 100)] }),
    createdAt: new Date(2_000),
    ...(named ? { supplementOf: { originReference: "CMD-1" } } : {}),
  };
}

function skusOf(lines: readonly InvoiceLine[]) {
  return lines.map((line) => [line.sku, line.substitution?.supplementReference ?? null]);
}

describe("la facture du mois d'un complément « article en plus »", () => {
  const named = simulateInvoiceDossier([origin(), supplement()]);
  const unnamed = simulateInvoiceDossier([origin(), supplement(false)]);

  it("🔴 aucun montant ne bouge : mêmes bases par taux, même TVA, même total", () => {
    expect(named.invoice.totalCents).toBe(unnamed.invoice.totalCents);
    expect(
      named.invoice.vat.categories.map((c) => [c.rate, c.taxableBaseCents, c.vatCents]),
    ).toEqual(unnamed.invoice.vat.categories.map((c) => [c.rate, c.taxableBaseCents, c.vatCents]));
    expect(named.differenceCents).toBe(unnamed.differenceCents);
  });

  it("🔴 ses lignes vont à part, et disent de quelle commande il est le complément", () => {
    expect(skusOf(unnamed.invoice.lines)).toEqual([["CRO", null]]);
    expect(skusOf(named.invoice.lines)).toEqual([
      ["CRO", null],
      ["CRO", "CMD-2"],
    ]);
    expect(named.invoice.lines[1]?.substitution).toEqual({
      supplementReference: "CMD-2",
      phrase: PHRASE,
    });
    expect(named.invoice.lines.reduce((sum, line) => sum + line.amountCents, 0)).toBe(
      unnamed.invoice.lines.reduce((sum, line) => sum + line.amountCents, 0),
    );
  });

  it("aucune remise de plafond n'est inventée", () => {
    const parts = named.invoice.vat.categories.flatMap((c) => c.allowances);

    expect(parts.filter((p) => p.amountCents !== 0)).toEqual([]);
  });
});

describe("le Factur-X et le PDF d'un complément « article en plus »", () => {
  const { invoice } = simulateInvoiceDossier([origin(), supplement()]);
  const issued = invoiceFromDossier(guardedDossierInput(issueInput({ vat: invoice.vat }), invoice));
  const xml = renderFacturXml(issued);

  it("🔴 la ligne du complément, et elle seule, porte la note BT-127", () => {
    const note = `<ram:IncludedNote><ram:Content>${PHRASE}</ram:Content></ram:IncludedNote>`;

    expect(xml.split(note)).toHaveLength(2);
    expect(facturXArithmeticViolations(xml)).toEqual([]);
  });

  it("🔴 le PDF imprime la phrase sous les lignes du complément", async () => {
    const pdf = await renderInvoicePdf({ invoice: issued, xml, fonts: TEST_FONTS, logo: null });

    expect(drawnUnicodeText(pdf).split(PHRASE)).toHaveLength(2);
  });
});
