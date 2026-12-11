import {
  InvalidManualInvoiceError,
  ManualDocumentDiscountTooLargeError,
  ProratedChargeWithoutBaseError,
} from "../../errors/manual-invoice-errors.js";
import { ManualAmount } from "../../value-objects/manual-amount.js";
import {
  calculateManualInvoice,
  DELIVERY_KEY,
  DOCUMENT_DISCOUNT_KEY,
} from "../manual-invoice-calculation.js";
import type { ManualInvoiceInput } from "../manual-invoice-input.js";
import { lineEntry, manualLine } from "./manual-invoice-fixtures.js";

/** Deux taux : `low` centimes à 5,5 %, `high` centimes à 20 %. */
function twoRates(low: number, high: number): ManualInvoiceInput["entries"] {
  return [
    lineEntry(manualLine("Pain", 5.5, low * 1_000)),
    lineEntry(manualLine("Mug", 20, high * 1_000)),
  ];
}

function partsOf(
  body: ReturnType<typeof calculateManualInvoice>,
  kind: "allowances" | "charges",
  key: string,
): readonly (readonly [number, number])[] {
  return body.vat.categories.map((category) => [
    category.rate,
    category[kind].find((part) => part.key === key)?.amountCents ?? 0,
  ]);
}

/** Étapes 3 et 4 (`plan-facture-libre.md`, § 2.9) : la facture, puis les frais. */
describe("calculateManualInvoice — remise sur la facture, livraison et frais", () => {
  it("applique un pourcentage par taux et l'arrondit par taux", () => {
    // 5 % de 10,01 € = 0,5005 → 0,50 ; 5 % de 9,99 € = 0,4995 → 0,50.
    const body = calculateManualInvoice({
      entries: twoRates(1_001, 999),
      documentDiscount: ManualAmount.percent(500),
    });

    expect(partsOf(body, "allowances", DOCUMENT_DISCOUNT_KEY)).toEqual([
      [5.5, 50],
      [20, 50],
    ]);
    expect(body.vat.allowancesCents).toBe(100);
    expect(body.allowanceChargeReasons).toEqual([
      { isCharge: false, key: DOCUMENT_DISCOUNT_KEY, reason: "Remise sur la facture (5 %)" },
    ]);
  });

  it("répartit un montant au prorata des bases après les remises de groupe", () => {
    const body = calculateManualInvoice({
      entries: [
        {
          kind: "group",
          heading: "G",
          discount: ManualAmount.amount(100),
          lines: [manualLine("Pain", 5.5, 400_000)],
        },
        lineEntry(manualLine("Mug", 20, 100_000)),
      ],
      documentDiscount: ManualAmount.amount(100),
    });

    expect(partsOf(body, "allowances", DOCUMENT_DISCOUNT_KEY)).toEqual([
      [5.5, 75],
      [20, 25],
    ]);
  });

  it("répartit la livraison au prorata de la base après remises, le reste au plus fort reste", () => {
    const body = calculateManualInvoice({ entries: twoRates(200, 100), deliveryCents: 1_000 });

    expect(partsOf(body, "charges", DELIVERY_KEY)).toEqual([
      [5.5, 667],
      [20, 333],
    ]);
    expect(body.vat.taxableBaseCents).toBe(1_300);
  });

  it("pose un frais libre à son taux choisi, ou au prorata", () => {
    const body = calculateManualInvoice({
      entries: twoRates(300, 100),
      fees: [
        { label: "Emballage cadeau", amountCents: 250, vatRate: 20 },
        { label: "Frais de dossier", amountCents: 100 },
      ],
    });

    expect(partsOf(body, "charges", "fee_1")).toEqual([
      [5.5, 0],
      [20, 250],
    ]);
    expect(partsOf(body, "charges", "fee_2")).toEqual([
      [5.5, 75],
      [20, 25],
    ]);
    expect(body.allowanceChargeReasons.map((r) => r.reason)).toEqual([
      "Emballage cadeau",
      "Frais de dossier",
    ]);
  });

  it("calcule la TVA une fois par taux, sur la base arrondie", () => {
    const body = calculateManualInvoice({
      entries: twoRates(1_001, 999),
      documentDiscount: ManualAmount.percent(500),
      deliveryCents: 500,
    });
    // 5,5 % : 1001 − 50 + 250 = 1201 → 66,055 → 66 ; 20 % : 999 − 50 + 250 = 1199 → 239,8 → 240.
    expect(body.vat.categories.map((c) => [c.taxableBaseCents, c.vatCents])).toEqual([
      [1_201, 66],
      [1_199, 240],
    ]);
    expect(body.vat.totalCents).toBe(2_400 + 306);
  });

  describe("les refus", () => {
    it("refuse une remise sur la facture qui annule un taux, en le nommant", () => {
      expect(() =>
        calculateManualInvoice({
          entries: twoRates(100, 1_000),
          documentDiscount: ManualAmount.percent(10_000),
        }),
      ).toThrow(new ManualDocumentDiscountTooLargeError(5.5));
      expect(() =>
        calculateManualInvoice({
          entries: twoRates(100, 100),
          documentDiscount: ManualAmount.amount(300),
        }),
      ).toThrow(ManualDocumentDiscountTooLargeError);
    });

    it("refuse une remise en pourcentage qui vaut 0 € une fois arrondie sur chaque taux", () => {
      // 0,01 % de 10 c et de 20 c : 0,001 c et 0,002 c → 0.
      expect(() =>
        calculateManualInvoice({
          entries: twoRates(10, 20),
          documentDiscount: ManualAmount.percent(1),
        }),
      ).toThrow("La remise de 0,01 % sur la facture vaut 0 € une fois arrondie");
    });

    it("refuse un frais au prorata sur une assiette nulle, et demande un taux", () => {
      const entries = [lineEntry(manualLine("Offert", 5.5, 0))];

      expect(() => calculateManualInvoice({ entries, deliveryCents: 500 })).toThrow(
        new ProratedChargeWithoutBaseError("Livraison"),
      );
      expect(() =>
        calculateManualInvoice({ entries, fees: [{ label: "Port", amountCents: 1 }] }),
      ).toThrow(/choisir un taux de TVA/u);
      expect(
        calculateManualInvoice({ entries, fees: [{ label: "Port", amountCents: 1, vatRate: 20 }] })
          .vat.totalCents,
      ).toBe(1);
    });

    it("refuse un frais sans intitulé, à zéro, ou à un taux impossible", () => {
      for (const fee of [
        { label: " ", amountCents: 10 },
        { label: "F", amountCents: 0 },
        { label: "F", amountCents: 10, vatRate: -1 },
      ]) {
        expect(() => calculateManualInvoice({ entries: twoRates(100, 100), fees: [fee] })).toThrow(
          InvalidManualInvoiceError,
        );
      }
      expect(() =>
        calculateManualInvoice({ entries: twoRates(100, 100), deliveryCents: -5 }),
      ).toThrow(InvalidManualInvoiceError);
    });
  });
});
