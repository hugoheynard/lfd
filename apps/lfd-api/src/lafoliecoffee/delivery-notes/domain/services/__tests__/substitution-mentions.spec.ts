import type { OrderSubstitution } from "../../../../orders/supplement/domain/ports/order-substitutions.reader.js";
import { undeliveredSentence } from "../delivery-note-pdf-undelivered.js";
import { replacingCeilingOf, replacingOf, substitutedOnNote } from "../substitution-mentions.js";
import { undeliveredOf } from "../undelivered-lines.js";
import { BREAD, CROISSANT, handedOverNote } from "./delivery-note-sheet.fixture.js";

/**
 * **Ce que les bons disent d'un remplacement d'article**
 * (`le-pointage-et-les-rattrapages.md`, partie 7) : le bon d'origine, par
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
    pairs: [
      {
        replaced: { sku: CROISSANT.sku, productName: "Croissant", quantity: 3, saleUnit: "piece" },
        replacement: { sku: "BRI", productName: "Brioche", quantity: 2, saleUnit: "piece" },
      },
    ],
    ceilingCents: null,
  };
}

/** Deux paires en un geste : les croissants par des brioches, le pain par une fougasse. */
function twoPairsOf(originOrderId: string): OrderSubstitution {
  const one = substitutionOf(originOrderId);
  return {
    ...one,
    pairs: [
      ...one.pairs,
      {
        replaced: { sku: BREAD.sku, productName: "Pain", quantity: 1, saleUnit: "piece" },
        replacement: { sku: "FOU", productName: "Fougasse", quantity: 1, saleUnit: "piece" },
      },
    ],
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

  it("🔴 deux paires : chaque article manquant dit SON remplaçant, jamais tous", () => {
    const note = handedOverNote();
    const lines = note.lines.map((line) => ({
      ...line,
      quantity: line.quantity - (line.sku === CROISSANT.sku ? 3 : 1),
    }));
    const state = { ...note, lines };
    const substituted = substitutedOnNote([twoPairsOf(state.orderId)], state);

    const undelivered = undeliveredOf([BREAD, CROISSANT], [state], state, substituted);

    expect(undeliveredSentence(undelivered)).toBe(
      "Non livré : 1 × Pain de campagne — remplacée par 1 × Fougasse (BL BL-160-1), " +
        "3 × Croissant — remplacée par 2 × Brioche (BL BL-160-1).",
    );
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
      {
        productName: "Croissant",
        quantity: 3,
        saleUnit: "piece",
        originOrderNumber: "ORD-142",
        replacement: { productName: "Brioche", quantity: 2, saleUnit: "piece" },
      },
    ]);
    expect(undeliveredSentence([], replacing)).toBe("En remplacement de 3 × Croissant (ORD-142).");
  });

  it("🔴 deux paires : chaque article remplacé avec SON remplaçant", () => {
    const supplementNote = { ...handedOverNote(), orderId: "ord_160" };

    const replacing = replacingOf([twoPairsOf("ord_origin")], supplementNote);

    expect(undeliveredSentence([], replacing)).toBe(
      "En remplacement de 3 × Croissant par 2 × Brioche (ORD-142), 1 × Pain par 1 × Fougasse (ORD-142).",
    );
  });

  it("une mention figée avant les paires se dit comme alors", () => {
    expect(
      undeliveredSentence(
        [],
        [
          {
            productName: "Croissant",
            quantity: 3,
            saleUnit: "piece",
            originOrderNumber: "ORD-142",
          },
          { productName: "Pain", quantity: 1, saleUnit: "piece", originOrderNumber: "ORD-142" },
        ],
      ),
    ).toBe("En remplacement de 3 × Croissant (ORD-142), 1 × Pain (ORD-142).");
  });

  it("🔴 ramené au prix commandé : la remise de plafond nomme tous les articles remplacés et la commande d'origine", () => {
    const supplementNote = { ...handedOverNote(), orderId: "ord_160" };
    const substitution = { ...twoPairsOf("ord_origin"), ceilingCents: 120 };

    const replacing = replacingOf([substitution], supplementNote);
    const ceiling = replacingCeilingOf([substitution], supplementNote);

    expect(ceiling).toBe(120);
    expect(undeliveredSentence([], replacing, ceiling)).toBe(
      "En remplacement de 3 × Croissant par 2 × Brioche (ORD-142), 1 × Pain par 1 × Fougasse (ORD-142).\n" +
        "Remplacement de 3 × Croissant, 1 × Pain (ORD-142) — ramené au prix commandé : - 1,20 € HT.",
    );
  });

  it("sans remise de plafond (remplaçant moins cher), le bon n'en dit rien", () => {
    const supplementNote = { ...handedOverNote(), orderId: "ord_160" };
    const substitution = substitutionOf("ord_origin");

    expect(replacingCeilingOf([substitution], supplementNote)).toBeNull();
    expect(undeliveredSentence([], replacingOf([substitution], supplementNote), null)).toBe(
      "En remplacement de 3 × Croissant (ORD-142).",
    );
  });

  it("le bon de l'origine ne porte jamais la remise du complément", () => {
    const state = handedOverNote();

    expect(
      replacingCeilingOf([{ ...substitutionOf(state.orderId), ceilingCents: 120 }], state),
    ).toBeNull();
  });

  it("rien à dire : aucune mention", () => {
    expect(undeliveredSentence([], [])).toBeNull();
  });
});
