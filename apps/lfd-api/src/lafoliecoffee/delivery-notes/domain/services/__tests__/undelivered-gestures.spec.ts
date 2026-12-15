import { undeliveredSentence } from "../delivery-note-pdf-undelivered.js";
import { undeliveredOf } from "../undelivered-lines.js";
import { BREAD, handedOverNote } from "./delivery-note-sheet.fixture.js";

/**
 * Régression (ORD-548, 2026-12-15) : des articles partis sous un geste
 * commercial, sur le bon d'ORD-788, se lisaient « Non livré » sur l'origine.
 */
describe("undeliveredOf — des articles partis sur un complément « geste commercial »", () => {
  const onGesture = (quantity: number) => [
    { sku: BREAD.sku, saleUnit: BREAD.saleUnit, quantity, orderNumber: "ORD-788" },
  ];
  const noteWith = (quantity: number) => ({
    ...handedOverNote(),
    lines: [{ ...BREAD, quantity }],
  });

  it("🔴 ils ne manquent pas : le bon dit où les trouver", () => {
    const note = noteWith(0);

    const missing = undeliveredOf([BREAD], [note], note, [], onGesture(12));

    expect(missing).toEqual([
      {
        productName: "Pain de campagne",
        quantity: 12,
        saleUnit: "piece",
        gestureOrderNumber: "ORD-788",
      },
    ]);
    expect(undeliveredSentence(missing)).toBe(
      "En geste commercial : 12 × Pain de campagne, voir ORD-788.",
    );
  });

  it("le reste manque vraiment, et se dit à part", () => {
    const note = noteWith(4);

    const missing = undeliveredOf([BREAD], [note], note, [], onGesture(5));

    expect(undeliveredSentence(missing)).toBe(
      "Non livré : 3 × Pain de campagne.\nEn geste commercial : 5 × Pain de campagne, voir ORD-788.",
    );
  });

  it("un geste ne dit jamais plus que ce qui manque au bon", () => {
    const note = noteWith(10);

    expect(undeliveredOf([BREAD], [note], note, [], onGesture(12))).toEqual([
      expect.objectContaining({ quantity: 2, gestureOrderNumber: "ORD-788" }),
    ]);
  });
});
