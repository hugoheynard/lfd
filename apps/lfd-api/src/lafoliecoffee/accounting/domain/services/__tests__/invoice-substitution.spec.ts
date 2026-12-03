import { issueInput } from "../../../../../invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { guardedDossierInput } from "./guarded-fixtures.js";
import { facturXArithmeticViolations } from "../../../../../invoicing/documents/domain/services/facturx-arithmetic.js";
import { renderFacturXml } from "../../../../../invoicing/documents/domain/services/facturx-xml.js";
import { renderInvoicePdf } from "../../../../../invoicing/documents/domain/services/invoice-pdf.js";
import { CEILING_DISCOUNT_KEY, substitutionCeilingKey } from "../invoice-discount-allowances.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import type { FrozenInvoiceOrder, InvoiceLine } from "../invoice-dossier.types.js";
import { invoiceFromDossier } from "../invoice-from-dossier.js";
import {
  substitutionCeilingCentsOf,
  substitutionLineNote,
  substitutionPrintedMention,
} from "../invoice-substitution-mentions.js";
import { TEST_FONTS } from "../../../../../invoicing/documents/domain/services/__tests__/invoice-fonts-fixture.js";
import { drawnUnicodeText } from "./pdf-objects.js";
import { frozenBon, goodsLine } from "./per-order-cycle-fixtures.js";
import { invoiceDocumentLinesOf } from "../invoice-document-lines.js";
import { invoiceDocumentOf } from "../../../../../invoicing/documents/domain/services/invoice-document-of.js";
import { euros } from "../../../../../invoicing/documents/domain/services/invoice-pdf-wording.js";
import { translateV1Lines } from "../../../../../invoicing/invoice/legacy-v1/translate-v1-body.js";

/**
 * **La facture d'un complément de remplacement** (`plan-prix-du-remplacement.md`,
 * § 2.3 bis et § 6.2). La preuve centrale : nommer le remplacement ne change
 * AUCUN montant — mêmes bases par taux, même TVA, même total qu'un dossier
 * qui ignore le remplacement. Seules changent la découpe des lignes (le
 * complément ne se fond dans aucune autre), la clé de la remise de plafond
 * et son motif. Les dates ne sont comparées qu'entre elles.
 */

const RATE = 5.5;
/** La remise de plafond du complément, HT. */
const CEILING = 40;

/** La commande d'origine : un croissant restant, et un pain au chocolat commandé à part (1,00 € HT pièce). */
function origin(): FrozenInvoiceOrder {
  return {
    ...frozenBon({
      reference: "CMD-1",
      lines: [goodsLine("CRO", RATE, 100), goodsLine("PAC", RATE, 100)],
    }),
    createdAt: new Date(1_000),
  };
}

/** Le complément : deux articles remplaçants, ramenés au prix commandé par une remise de plafond. */
function supplement(named = true): FrozenInvoiceOrder {
  const bon = frozenBon({
    reference: "CMD-2",
    lines: [goodsLine("PAC", RATE, 100), goodsLine("CHA", RATE, 100)],
    pickupDiscountCents: CEILING,
  });
  return {
    ...bon,
    createdAt: new Date(2_000),
    basketDiscounts: [
      {
        promotionId: null,
        kind: "ceiling",
        label: "Ramené au prix de l'article remplacé",
        parts: [{ rate: RATE, amountCents: CEILING }],
      },
    ],
    ...(named
      ? {
          substitution: {
            originReference: "CMD-1",
            replaced: [
              { productName: "Croissant", quantity: 2, saleUnit: "piece" as const },
              { productName: "Pain aux raisins", quantity: 1, saleUnit: "piece" as const },
            ],
          },
        }
      : {}),
  };
}

const PHRASE = "Remplacement de 2 × Croissant, 1 × Pain aux raisins (CMD-1)";

function skusOf(lines: readonly InvoiceLine[]) {
  return lines.map((line) => [line.sku, line.substitution?.supplementReference ?? null]);
}

describe("la facture du mois d'un complément de remplacement", () => {
  const named = simulateInvoiceDossier([origin(), supplement()]);
  const unnamed = simulateInvoiceDossier([origin(), supplement(false)]);

  it("🔴 aucun montant ne bouge : mêmes bases par taux, même TVA, même total", () => {
    expect(named.invoice.totalCents).toBe(unnamed.invoice.totalCents);
    expect(
      named.invoice.vat.categories.map((c) => [c.rate, c.taxableBaseCents, c.vatCents]),
    ).toEqual(unnamed.invoice.vat.categories.map((c) => [c.rate, c.taxableBaseCents, c.vatCents]));
    expect(named.differenceCents).toBe(unnamed.differenceCents);
  });

  it("🔴 une ligne du complément ne se regroupe pas avec le même article d'une autre commande, et ses lignes suivent les autres", () => {
    expect(skusOf(unnamed.invoice.lines)).toEqual([
      ["CHA", null],
      ["CRO", null],
      ["PAC", null],
    ]);
    expect(skusOf(named.invoice.lines)).toEqual([
      ["CRO", null],
      ["PAC", null],
      ["CHA", "CMD-2"],
      ["PAC", "CMD-2"],
    ]);
    expect(named.invoice.lines.find((l) => l.substitution !== undefined)?.substitution).toEqual({
      supplementReference: "CMD-2",
      phrase: PHRASE,
    });
  });

  it("🔴 la remise de plafond reste une remise de document, sous la clé du complément, et son motif nomme le remplacement", () => {
    const parts = named.invoice.vat.categories.flatMap((c) => c.allowances);

    expect(parts.filter((p) => p.amountCents !== 0)).toEqual([
      {
        key: substitutionCeilingKey("CMD-2"),
        label: `${PHRASE}, ramené au prix commandé`,
        amountCents: CEILING,
      },
    ]);
    expect(substitutionCeilingCentsOf(named.invoice.vat, "CMD-2")).toBe(CEILING);
  });

  it("sans remplacement lisible, la remise garde la clé commune et le libellé figé", () => {
    const parts = unnamed.invoice.vat.categories.flatMap((c) => c.allowances);

    expect(parts.filter((p) => p.amountCents !== 0)).toEqual([
      {
        key: CEILING_DISCOUNT_KEY,
        label: "Ramené au prix de l'article remplacé",
        amountCents: CEILING,
      },
    ]);
  });

  it("deux remplacements du mois : deux remises, chacune son motif, au même total", () => {
    const second = (named: boolean): FrozenInvoiceOrder => ({
      ...supplement(named),
      reference: "CMD-3",
      createdAt: new Date(3_000),
    });
    const both = simulateInvoiceDossier([origin(), supplement(), second(true)]);
    const keys = both.invoice.vat.categories
      .flatMap((c) => c.allowances)
      .filter((p) => p.amountCents !== 0)
      .map((p) => p.key);

    expect(keys).toEqual([substitutionCeilingKey("CMD-2"), substitutionCeilingKey("CMD-3")]);
    expect(both.invoice.totalCents).toBe(
      simulateInvoiceDossier([origin(), supplement(false), second(false)]).invoice.totalCents,
    );
  });
});

describe("les mots du remplacement", () => {
  const substitution = { supplementReference: "CMD-2", phrase: PHRASE };

  it("🔴 sous les lignes, sur le papier : la phrase et la remise de plafond, HT", () => {
    expect(substitutionPrintedMention(substitution, 120)).toBe(
      `${PHRASE} — ramené au prix commandé : -1,20\u00a0€ HT`,
    );
  });

  it("un remplaçant moins cher : la seule phrase, sans remise inventée", () => {
    expect(substitutionPrintedMention(substitution, 0)).toBe(PHRASE);
    expect(substitutionLineNote(substitution, 0)).toBe(PHRASE);
  });

  it("🔴 la note de ligne (BT-127) cite la remise de document", () => {
    expect(substitutionLineNote(substitution, 120)).toBe(
      `${PHRASE}, ramené au prix commandé par la remise de document`,
    );
  });
});

describe("le Factur-X d'un complément de remplacement", () => {
  const { invoice } = simulateInvoiceDossier([origin(), supplement()]);
  const issued = invoiceFromDossier(guardedDossierInput(issueInput({ vat: invoice.vat }), invoice));
  const xml = renderFacturXml(issued);
  const reason = `${PHRASE}, ramené au prix commandé`;

  it("🔴 la remise reste une BG-20, son motif (BT-97) nomme le remplacement", () => {
    expect(xml).toContain(
      `<ram:SpecifiedTradeAllowanceCharge><ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator><ram:ActualAmount>0.40</ram:ActualAmount><ram:Reason>${reason}</ram:Reason>`,
    );
  });

  it("🔴 chaque ligne du complément, et elles seules, portent la note BT-127", () => {
    const note = `<ram:IncludedNote><ram:Content>${reason} par la remise de document</ram:Content></ram:IncludedNote>`;

    expect(xml.split(note)).toHaveLength(3);
    expect(xml).toContain("<ram:LineTotalAmount>1.00</ram:LineTotalAmount>");
    expect(facturXArithmeticViolations(xml)).toEqual([]);
  });

  it("🔴 le PDF imprime, sous les lignes du complément, la phrase et la remise de plafond", async () => {
    const pdf = await renderInvoicePdf({ invoice: issued, xml, fonts: TEST_FONTS, logo: null });
    const printed = drawnUnicodeText(pdf);

    expect(printed).toContain(`${PHRASE} — ramené au prix commandé : -0,40`);
    expect(printed.split(PHRASE)).toHaveLength(2);
  });

  it("🔴 la ligne émise porte le remplacement en mots : son groupe, sa mention et sa note", () => {
    const lines = invoiceDocumentOf(issued.toState()).lines.filter((l) => l.group === "CMD-2");

    expect(lines).toHaveLength(2);
    expect(
      lines.every(
        (l) =>
          l.printedGroupMention ===
          substitutionPrintedMention({ supplementReference: "CMD-2", phrase: PHRASE }, CEILING),
      ),
    ).toBe(true);
    expect(
      lines.every((l) => l.note === `${PHRASE}, ramené au prix commandé par la remise de document`),
    ).toBe(true);
  });
});

describe("le plafond composé par l'application (`plan-bloc-invoicing.md`, § 5.2)", () => {
  const { invoice } = simulateInvoiceDossier([origin(), supplement()]);
  const commerce = invoice.lines.filter((l) => l.substitution !== undefined);
  const composed = invoiceDocumentLinesOf(commerce, invoice.vat);

  it("🔴 le montant imprimé est la remise ventilée sous la clé du complément, au centime", () => {
    const ventilated = invoice.vat.categories
      .flatMap((c) => c.allowances)
      .filter((part) => part.key === substitutionCeilingKey("CMD-2"))
      .reduce((total, part) => total + part.amountCents, 0);

    expect(ventilated).toBe(CEILING);
    expect(composed.map((l) => l.printedGroupMention)).toEqual([
      `${PHRASE} — ramené au prix commandé : ${euros(-ventilated)} HT`,
      `${PHRASE} — ramené au prix commandé : ${euros(-ventilated)} HT`,
    ]);
  });

  it("🔴 l'application écrit les mêmes textes que la copie figée de la v1", () => {
    expect(composed).toEqual(translateV1Lines(commerce, invoice.vat));
  });
});
