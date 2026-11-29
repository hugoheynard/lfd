import type { OrderSubstitution } from "../../../../orders/supplement/domain/ports/order-substitutions.reader.js";
import { undeliveredSentence } from "../delivery-note-pdf-undelivered.js";
import { replacingOf, substitutedOnNote } from "../substitution-mentions.js";
import { undeliveredOf } from "../undelivered-lines.js";
import { BREAD, CROISSANT, handedOverNote } from "./delivery-note-sheet.fixture.js";

/**
 * **Ce que les bons disent d'un remplacement d'article**
 * (`plan-pointage-avant-facture.md`, § 35, partie 7) : le bon d'origine, par
 * quoi l'article manquant a été remplacé ; le bon du complément, ce qu'il
 * remplace.
 */

/** Trois croissants de la commande remplacés par deux brioches, facturées par ORD-160. */
function substitutionOf(originOrderId: string): OrderSubstitution {
  return {
    originOrderId,
    originOrderNumber: "ORD-142",
    supplementOrderId: "ord_160",
    supplementOrderNumber: "ORD-160",
    supplementNoteNumber: "BL-160-1",
    replaced: { sku: CROISSANT.sku, productName: "Croissant", quantity: 3, saleUnit: "piece" },
    replacements: [{ sku: "BRI", productName: "Brioche", quantity: 2, saleUnit: "piece" }],
  };
}

describe("le bon de la commande d'origine", () => {
  it("🔴 dit, sous « Non livré », par quoi l'article a été remplacé, et sur quel bon", () => {
    const note = handedOverNote();
    const lines = note.lines.map((line) => ({
      ...line,
      quantity: line.sku === CROISSANT.sku ? line.quantity - 3 : line.quantity,
    }));
    const state = { ...note, lines };
    const substituted = substitutedOnNote([substitutionOf(state.orderId)], state);

    const undelivered = undeliveredOf([BREAD, CROISSANT], [state], state, substituted);

    expect(undelivered).toEqual([
      {
        productName: "Croissant",
        quantity: 3,
        saleUnit: "piece",
        replacedBy: [
          { productName: "Brioche", quantity: 2, saleUnit: "piece", noteNumber: "BL-160-1" },
        ],
      },
    ]);
    expect(undeliveredSentence(undelivered)).toBe(
      "Non livré : 3 × Croissant — remplacée par 2 × Brioche (BL BL-160-1).",
    );
    expect(replacingOf([substitutionOf(state.orderId)], state)).toEqual([]);
  });

  it("un remplacement d'une autre commande ne dit rien ici", () => {
    const state = handedOverNote();

    expect(substitutedOnNote([substitutionOf("ord_autre")], state)).toEqual([]);
  });
});

describe("le bon du complément", () => {
  it("🔴 dit ce qu'il remplace, et de quelle commande", () => {
    const supplementNote = { ...handedOverNote(), orderId: "ord_160" };

    const replacing = replacingOf([substitutionOf("ord_origin")], supplementNote);

    expect(replacing).toEqual([
      { productName: "Croissant", quantity: 3, saleUnit: "piece", originOrderNumber: "ORD-142" },
    ]);
    expect(undeliveredSentence([], replacing)).toBe("En remplacement de 3 × Croissant (ORD-142).");
  });

  it("rien à dire : aucune mention", () => {
    expect(undeliveredSentence([], [])).toBeNull();
  });
});
