import {
  facturXArithmeticViolations,
  renderFacturXml,
  renderInvoicePdf,
} from "../../../../../invoicing/channels/documents/index.js";
import { TEST_FONTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { drawnUnicodeText } from "../../../../../invoicing/channels/__tests__/pdf-objects.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import type { FrozenInvoiceLine, FrozenInvoiceOrder } from "../invoice-dossier.types.js";
import { withoutGiftLines } from "../invoice-gift-line.js";
import { mergeInvoiceLines } from "../invoice-line-merging.js";
import { orderPretaxCents } from "../invoice-order-consistency.js";
import type { InvoiceableOrder } from "../monthly-invoicing.js";
import { periodQuoteFigures, sameBilledContent } from "../period-quote-fingerprint.js";
import {
  CIDER_VALUE,
  gestureCider,
  giftAloneAtItsRate,
  giftBesideGesture,
  giftCider,
  giftedBon,
  PAID_CIDER,
} from "./facturx-gift-sample.js";
import { goodsLine, frozenBon } from "./per-order-cycle-fixtures.js";

/**
 * Le cadeau d'une commande sur sa facture
 * (`documentation/promotions/plan-une-seule-bouteille.md`, U7) : une ligne à 0 €, et
 * aucun montant qui bouge.
 */

/** Une payée que le prix a ramenée à 0 €, sans geste ni offre. */
const FREE_BUT_PAID: FrozenInvoiceLine = {
  ...PAID_CIDER,
  unitPriceMillicents: 0,
  lineTotalCents: 0,
};

function cidersOf(orders: readonly FrozenInvoiceOrder[]) {
  return simulateInvoiceDossier(orders).invoice.lines.filter((line) => line.sku === "CID");
}

describe("les lignes", () => {
  it("🔴 le cadeau vient après la payée du même article, à 0 €", () => {
    const lines = cidersOf([giftedBon("ORD-1", [giftCider(2, CIDER_VALUE), PAID_CIDER])]);

    expect(lines.map((line) => [line.quantityThousandths, line.amountCents, line.gift])).toEqual([
      [2_000, 1_333, undefined],
      [2_000, 0, true],
    ]);
  });

  it("🔴 ne se fond ni dans une payée tombée à 0 €, ni dans un geste offert, même regroupées", () => {
    const bon = giftedBon("ORD-1", [
      FREE_BUT_PAID,
      gestureCider("ORD-1"),
      giftCider(2, CIDER_VALUE),
      giftCider(3, null),
    ]);
    const lines = cidersOf([bon]);

    expect(lines.map((line) => [line.quantityThousandths, line.gift ?? false])).toEqual([
      [2_000, false],
      [2_000, true],
      [3_000, true],
      [1_000, false],
    ]);
    expect(mergeInvoiceLines(lines)).toEqual(lines);
  });

  it("le même cadeau de deux bons tient sur une ligne, à deux valeurs sur deux", () => {
    const of = (value: number) => giftedBon(`ORD-${String(value)}`, [giftCider(2, value)]);

    expect(
      cidersOf([
        giftedBon("ORD-1", [giftCider(2, CIDER_VALUE)]),
        giftedBon("ORD-2", [giftCider(3, CIDER_VALUE)]),
      ]).map((line) => line.quantityThousandths),
    ).toEqual([5_000]);
    expect(cidersOf([of(CIDER_VALUE), of(700_000)])).toHaveLength(2);
  });

  it("un article vendu au poids et offert à la pièce n'arrête pas la facture", () => {
    const weighed: FrozenInvoiceLine = { ...PAID_CIDER, saleUnit: "weight", quantity: 1_000 };

    expect(
      cidersOf([giftedBon("ORD-1", [giftCider(1, null), weighed])]).map((line) => line.unitCode),
    ).toEqual(["KGM", "H87"]);
  });
});

describe("les montants", () => {
  /** Remise, bon de fidélité, et un port qui suit la marchandise, sur deux taux. */
  const plain = frozenBon({
    reference: "ORD-1",
    lines: [goodsLine("PAIN", 5.5, 2_333), goodsLine("FLAN", 10, 499)],
    pickupDiscountCents: 283,
    voucherCents: 101,
    deliveryFeeCents: 333,
    deliveryVatMode: "follows_goods",
  });
  const gifted = { ...plain, lines: [...plain.lines, giftCider(3, CIDER_VALUE)] };

  it("🔴 la facture gagne une catégorie 20 % à zéro, et rien d'autre", () => {
    const before = simulateInvoiceDossier([plain]);
    const after = simulateInvoiceDossier([gifted]);
    const { categories, ...totals } = after.invoice.vat;
    const { categories: known, ...expected } = before.invoice.vat;

    expect(totals).toEqual(expected);
    expect(categories.slice(0, -1)).toEqual(known);
    expect(categories.at(-1)).toMatchObject({
      rate: 20,
      goodsHtCents: 0,
      taxableBaseCents: 0,
      vatCents: 0,
    });
    expect(categories.at(-1)?.allowances.every((part) => part.amountCents === 0)).toBe(true);
    expect(after.differenceCents).toBe(before.differenceCents);
    expect(after.inconsistentOrders).toEqual([]);
    expect(orderPretaxCents(gifted)).toBe(orderPretaxCents(plain));
  });

  it("sans cadeau, le bon est rendu tel quel", () => {
    expect(withoutGiftLines(plain)).toBe(plain);
    expect(withoutGiftLines(gifted)).toEqual(plain);
  });
});

describe("l'empreinte d'un devis de période", () => {
  function invoiceable(frozen: FrozenInvoiceOrder): InvoiceableOrder {
    return {
      orderId: "ord_1",
      orderNumber: "ORD-1",
      companyId: "co_1",
      placedAt: new Date(0),
      receivedOn: null,
      billedCompanyId: null,
      deliveryNoteNumbers: [],
      budgetCommitment: null,
      notPointed: false,
      adjustmentPendingSince: null,
      frozen,
    };
  }
  const plain = invoiceable(giftedBon("ORD-1", [PAID_CIDER]));
  const gifted = invoiceable(giftedBon("ORD-1", [PAID_CIDER, giftCider(3, null)]));

  it("🔴 un devis en attente ne se périme pas parce que la facture dit le cadeau", () => {
    expect(periodQuoteFigures([gifted])).toEqual(periodQuoteFigures([plain]));
  });

  it("sous le verrou de l'émission, un cadeau qui a changé se voit", () => {
    const fewer = invoiceable(giftedBon("ORD-1", [PAID_CIDER, giftCider(2, null)]));

    expect(sameBilledContent(gifted, fewer)).toBe(false);
    expect(sameBilledContent(gifted, gifted)).toBe(true);
  });
});

describe("la pièce", () => {
  it("🔴 valeur connue : prix brut, rabais entier, « Remise 100 % : Offert »", () => {
    const xml = renderFacturXml(giftAloneAtItsRate());

    expect(xml).toContain("Remise 100 % : Offert<");
    expect(xml).toContain("<ram:ChargeAmount>6.66667</ram:ChargeAmount>");
    expect(xml).toContain("<ram:ActualAmount>6.66667</ram:ActualAmount>");
    expect(xml).toMatch(
      /<ram:CalculatedAmount>0\.00<\/ram:CalculatedAmount>.*?<ram:BasisAmount>0\.00<\/ram:BasisAmount>.*?<ram:RateApplicablePercent>20/u,
    );
    expect(facturXArithmeticViolations(xml)).toEqual([]);
  });

  it("🔴 un geste offert et un cadeau du même article restent deux lignes, qui se nomment", async () => {
    const invoice = giftBesideGesture();
    const xml = renderFacturXml(invoice);
    const ciders = invoice.toState().lines.filter((line) => line.itemReference === "CID");

    expect(
      ciders.map((line) => [
        line.quantityThousandths,
        line.amountCents,
        line.allowanceReasons?.[0] ?? null,
        line.note ?? null,
      ]),
    ).toEqual([
      [2_000, 1_333, null, null],
      [2_000, 0, "Offert", null],
      [3_000, 0, null, "Offert"],
      [1_000, 0, "Geste commercial offert", "Geste commercial sur ORD-K1"],
    ]);
    // Sans valeur enregistrée, aucun prix d'origine n'est écrit.
    expect(ciders[2]).not.toHaveProperty("grossUnitPriceMillicents");
    expect(xml).toContain("<ram:Content>Offert</ram:Content>");
    expect(facturXArithmeticViolations(xml)).toEqual([]);

    const pdf = drawnUnicodeText(
      await renderInvoicePdf({ invoice, xml, fonts: TEST_FONTS, logo: null }),
    );
    expect(pdf).toContain("Remise 100 % : Offert");
    expect(pdf).toContain("Remise 100 % : Geste commercial offert");
    // La remise du cadeau, et la note seule de celui d'une commande d'avant.
    expect(pdf.match(/(?<!: )Offert/gu)).toHaveLength(1);
  });
});
