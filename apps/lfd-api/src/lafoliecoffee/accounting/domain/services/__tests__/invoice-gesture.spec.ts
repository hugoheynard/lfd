import { facturXArithmeticViolations } from "../../../../../invoicing/channels/documents/index.js";
import { renderFacturXml } from "../../../../../invoicing/channels/documents/index.js";
import { renderInvoicePdf } from "../../../../../invoicing/channels/documents/index.js";
import { TEST_FONTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { drawnUnicodeText } from "../../../../../invoicing/channels/__tests__/pdf-objects.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import { GESTURE_SUPPLEMENT, gestureInvoice, gestureOrders } from "./facturx-gesture-sample.js";

/**
 * **La facture d'un complément de geste commercial** (`plan-geste-commercial.md`,
 * § 5) : ses lignes ne se regroupent avec aucune autre, la promotion ne
 * disparaît pas d'une ligne à geste, et le Factur-X garde un seul rabais
 * unitaire (BT-147) égal à l'écart total. Le Schematron EN 16931 passe sur la
 * même pièce (`facturx-schematron.spec.ts`, « geste-commercial »).
 */

const PHRASE = `Geste commercial sur CMD-G1`;

describe("la facture du mois d'un complément de geste", () => {
  const { lines } = simulateInvoiceDossier(gestureOrders()).invoice;

  it("🔴 ses lignes vont à part, et disent sur quelle commande porte le geste", () => {
    expect(lines.map((line) => [line.sku, line.substitution?.supplementReference ?? null])).toEqual(
      [
        ["CROI", null],
        ["PAIN", null],
        ["CROI", GESTURE_SUPPLEMENT],
        ["PAIN", GESTURE_SUPPLEMENT],
      ],
    );
    expect(lines[2]?.substitution?.phrase).toBe(PHRASE);
  });

  it("🔴 la promotion reste sur la ligne à geste, suivie du geste", () => {
    expect(lines[2]?.priceDiscount).toEqual({
      grossUnitPriceMillicents: 93_000,
      labels: ["Printemps -12 %", "Geste commercial -50 %"],
    });
    expect(lines[3]?.priceDiscount?.labels).toEqual(["Geste commercial offert"]);
  });
});

describe("le Factur-X et le PDF d'un complément de geste", () => {
  const invoice = gestureInvoice();
  const xml = renderFacturXml(invoice);

  it("BT-148 le prix avant promotion, BT-147 l'écart total, BT-146 le net", () => {
    const croissant = /<ram:GrossPriceProductTradePrice>.*?<\/ram:NetPriceProductTradePrice>/gu;
    const prices = xml.match(croissant) ?? [];
    const gesture = prices.find((price) => price.includes("<ram:ActualAmount>0.5208<"));

    expect(gesture).toContain("<ram:ChargeAmount>0.93</ram:ChargeAmount>");
    expect(gesture).toContain(
      "<ram:NetPriceProductTradePrice><ram:ChargeAmount>0.4092</ram:ChargeAmount>",
    );
    expect(facturXArithmeticViolations(xml)).toEqual([]);
  });

  it("BT-127 cite la promotion puis le geste, jamais son motif", () => {
    expect(xml).toContain("Remise 56 % : Printemps -12 %, Geste commercial -50 %");
    expect(xml).toContain("Remise 100 % : Geste commercial offert");
    expect(xml).not.toContain("damaged");
    expect(xml).not.toContain("goodwill");
  });

  it("le PDF imprime le geste sous la ligne et la phrase sous le complément", async () => {
    const pdf = await renderInvoicePdf({ invoice, xml, fonts: TEST_FONTS, logo: null });
    // Une ligne repliée se lit d'un tenant : le repli n'est pas le sujet.
    const text = drawnUnicodeText(pdf).replace(/\s+/gu, " ");

    expect(text).toContain("Geste commercial -50 %");
    expect(text).toContain(PHRASE);
  });
});
