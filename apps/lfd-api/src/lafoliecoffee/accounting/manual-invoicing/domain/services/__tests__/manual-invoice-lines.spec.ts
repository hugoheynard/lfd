import {
  InvalidManualInvoiceError,
  ManualDiscountRoundsToZeroError,
  ManualGroupDiscountTooLargeError,
  ManualInvoiceWithoutLinesError,
  ManualLineDiscountTooLargeError,
} from "../../errors/manual-invoice-errors.js";
import { ManualAmount } from "../../value-objects/manual-amount.js";
import { calculateManualInvoice } from "../manual-invoice-calculation.js";
import { lineEntry, manualLine } from "./manual-invoice-fixtures.js";

/** Étapes 1 et 2 du calcul (`plan-facture-libre.md`, § 2.9) : la ligne, puis le groupe. */
describe("calculateManualInvoice — les lignes", () => {
  it("arrondit le HT d'une quantité en millièmes au centime, demi vers le haut", () => {
    // 1,5 × 1,33333 € = 1,999995 € → 2,00 €.
    const { lines } = calculateManualInvoice({
      entries: [
        lineEntry(
          manualLine("Farine", 5.5, 133_333, 1_500, { itemReference: "FAR-1", unitCode: "KGM" }),
        ),
      ],
    });

    expect(lines).toEqual([
      {
        label: "Farine",
        itemReference: "FAR-1",
        unitCode: "KGM",
        quantityThousandths: 1_500,
        unitPriceMillicents: 133_333,
        vatRate: 5.5,
        amountCents: 200,
      },
    ]);
  });

  it("pose un rabais en pourcentage en prix brut et prix net (BT-147)", () => {
    const discount = ManualAmount.percent(1_000);
    const [line] = calculateManualInvoice({
      entries: [lineEntry(manualLine("Croissant", 5.5, 150_000, 10_000, { discount }))],
    }).lines;

    expect(line).toMatchObject({
      grossUnitPriceMillicents: 150_000,
      unitPriceMillicents: 135_000,
      allowanceReasons: ["Remise de 10 %"],
      amountCents: 1_350,
    });
  });

  it("arrondit un rabais en pourcentage au millicentime", () => {
    // 3 % de 1,23457 € = 0,0370371 € → 3 704 millicentimes.
    const discount = ManualAmount.percent(300);
    const [line] = calculateManualInvoice({
      entries: [lineEntry(manualLine("Thé", 20, 123_457, 1_000, { discount }))],
    }).lines;

    expect(line?.unitPriceMillicents).toBe(123_457 - 3_704);
  });

  it("pose un rabais en montant en millicentimes par unité", () => {
    const discount = ManualAmount.amount(5_000);
    const [line] = calculateManualInvoice({
      entries: [lineEntry(manualLine("Mug", 20, 900_000, 2_000, { discount }))],
    }).lines;

    expect(line).toMatchObject({ unitPriceMillicents: 895_000, amountCents: 1_790 });
  });

  it("répartit une remise de groupe de 1 c sur trois lignes : la première la porte en BG-27", () => {
    const lines = calculateManualInvoice({
      entries: [
        {
          kind: "group",
          heading: "Viennoiseries",
          discount: ManualAmount.amount(1),
          lines: [
            manualLine("A", 5.5, 100_000),
            manualLine("B", 5.5, 100_000),
            manualLine("C", 20, 100_000),
          ],
        },
      ],
    }).lines;

    expect(lines.map((l) => l.amountCents)).toEqual([99, 100, 100]);
    expect(lines[0]?.lineAllowance).toEqual({
      amountCents: 1,
      reason: "Remise du groupe Viennoiseries",
    });
    expect(lines[1]).not.toHaveProperty("lineAllowance");
    expect(lines.every((l) => l.heading === "Viennoiseries")).toBe(true);
  });

  it("répartit une remise de groupe en pourcentage au prorata du HT après le rabais de ligne", () => {
    const lines = calculateManualInvoice({
      entries: [
        {
          kind: "group",
          heading: "Pains",
          discount: ManualAmount.percent(1_000),
          lines: [
            manualLine("Pain", 5.5, 1_200_000, 1_000, { discount: ManualAmount.amount(200_000) }),
            manualLine("Baguette", 5.5, 500_000),
          ],
        },
      ],
    }).lines;

    expect(lines.map((l) => [l.amountCents, l.lineAllowance?.amountCents])).toEqual([
      [900, 100],
      [450, 50],
    ]);
  });

  it("garde l'ordre de la saisie : ligne libre, puis groupe", () => {
    const lines = calculateManualInvoice({
      entries: [
        lineEntry(manualLine("Libre", 20, 100_000)),
        { kind: "group", heading: "G", lines: [manualLine("Dans G", 20, 100_000)] },
      ],
    }).lines;

    expect(lines.map((l) => [l.label, l.heading])).toEqual([
      ["Libre", undefined],
      ["Dans G", "G"],
    ]);
  });

  describe("les refus", () => {
    it("refuse une facture sans ligne", () => {
      expect(() => calculateManualInvoice({ entries: [] })).toThrow(ManualInvoiceWithoutLinesError);
    });

    it("refuse un rabais qui annule la ligne, en la nommant", () => {
      for (const discount of [ManualAmount.percent(10_000), ManualAmount.amount(150_000)]) {
        expect(() =>
          calculateManualInvoice({
            entries: [
              lineEntry(manualLine("Pain", 5.5, 100_000)),
              lineEntry(manualLine("Croissant", 5.5, 150_000, 1_000, { discount })),
            ],
          }),
        ).toThrow(/ligne 2 \(Croissant\)/u);
      }
      expect(() =>
        calculateManualInvoice({
          entries: [
            lineEntry(
              manualLine("X", 5.5, 100_000, 1_000, { discount: ManualAmount.percent(20_000) }),
            ),
          ],
        }),
      ).toThrow(ManualLineDiscountTooLargeError);
    });

    it("refuse une remise de groupe qui annule le groupe, en le nommant", () => {
      expect(() =>
        calculateManualInvoice({
          entries: [
            {
              kind: "group",
              heading: "Objets",
              discount: ManualAmount.amount(1_000),
              lines: [manualLine("Mug", 20, 1_000_000)],
            },
          ],
        }),
      ).toThrow(new ManualGroupDiscountTooLargeError("Objets", null));
    });

    it("refuse une remise de groupe qui annule une de ses lignes, en la nommant", () => {
      // 900 c sur 1 c et 1 000 c : la ligne à 1 c reçoit le centime de reste.
      expect(() =>
        calculateManualInvoice({
          entries: [
            {
              kind: "group",
              heading: "Lot",
              discount: ManualAmount.amount(900),
              lines: [manualLine("Échantillon", 20, 1_000), manualLine("Coffret", 20, 1_000_000)],
            },
          ],
        }),
      ).toThrow(/sa ligne 1 \(Échantillon\)/u);
    });

    it("refuse une remise de groupe en pourcentage qui vaut 0 € une fois arrondie", () => {
      expect(() =>
        calculateManualInvoice({
          entries: [
            {
              kind: "group",
              heading: "Menu",
              discount: ManualAmount.percent(1),
              lines: [manualLine("Bonbon", 5.5, 10_000)],
            },
          ],
        }),
      ).toThrow(new ManualDiscountRoundsToZeroError("0,01 %", "du groupe « Menu »"));
    });

    it("admet une ligne à prix 0 sans remise", () => {
      expect(
        calculateManualInvoice({ entries: [lineEntry(manualLine("Offert", 5.5, 0))] }).vat
          .totalCents,
      ).toBe(0);
    });

    it("refuse une saisie mal formée", () => {
      for (const line of [
        manualLine(" ", 20, 100),
        manualLine("Q", 20, 100, 0),
        manualLine("Q", 20, 100, 1.5),
        manualLine("Pièce coupée", 20, 100, 1_500),
        manualLine("P", 20, -1),
        manualLine("T", -5, 100),
      ]) {
        expect(() => calculateManualInvoice({ entries: [lineEntry(line)] })).toThrow(
          InvalidManualInvoiceError,
        );
      }
    });

    it("refuse un groupe sans intitulé, vide, ou deux groupes du même nom", () => {
      const line = manualLine("L", 20, 100);
      for (const entries of [
        [{ kind: "group" as const, heading: " ", lines: [line] }],
        [{ kind: "group" as const, heading: "G", lines: [] }],
        [
          { kind: "group" as const, heading: "G", lines: [line] },
          { kind: "group" as const, heading: "G", lines: [line] },
        ],
      ]) {
        expect(() => calculateManualInvoice({ entries })).toThrow(InvalidManualInvoiceError);
      }
    });
  });
});
