import { correctedArticlesOf, type CorrectableLine } from "../admin-order-adjustments-view.js";
import { correctionRecord } from "../../../supplement/application/__tests__/adjustment-reading-doubles.js";

/*
 * Ce qu'une correction du livré a changé, article par article : le cas
 * d'ORD-154, 80 pains commandés et 50 livrés, que la fiche ne disait pas.
 */

const BREAD: CorrectableLine = {
  sku: "PAI-001-1",
  productName: "Pain de campagne",
  quantity: 80,
  saleUnit: "piece",
};
const CROISSANT: CorrectableLine = {
  sku: "VIE-001-1",
  productName: "Croissant",
  quantity: 12,
  saleUnit: "piece",
};
const CHEESE: CorrectableLine = {
  sku: "FRO-001-1",
  productName: "Comté",
  quantity: 1_500,
  saleUnit: "weight",
};

describe("les articles d'une correction du livré", () => {
  it("dit commandé et livré des seuls articles qui diffèrent, dans l'ordre de la commande", () => {
    const correction = correctionRecord({
      departing: [
        { sku: CHEESE.sku, quantity: 1_200 },
        { sku: CROISSANT.sku, quantity: 12 },
        { sku: BREAD.sku, quantity: 50 },
      ],
    });

    expect(correctedArticlesOf(correction, [BREAD, CROISSANT, CHEESE])).toEqual([
      {
        sku: BREAD.sku,
        productName: "Pain de campagne",
        saleUnit: "piece",
        ordered: 80,
        delivered: 50,
      },
      {
        sku: CHEESE.sku,
        productName: "Comté",
        saleUnit: "weight",
        ordered: 1_500,
        delivered: 1_200,
      },
    ]);
  });

  it("dit un article qui n'est pas parti du tout : livré 0", () => {
    const correction = correctionRecord({ departing: [{ sku: BREAD.sku, quantity: 0 }] });

    expect(correctedArticlesOf(correction, [BREAD])).toEqual([
      expect.objectContaining({ sku: BREAD.sku, ordered: 80, delivered: 0 }),
    ]);
  });

  it("ne prête aucun livré à un article que la correction ne nomme pas", () => {
    const correction = correctionRecord({ departing: [{ sku: BREAD.sku, quantity: 50 }] });

    expect(correctedArticlesOf(correction, [BREAD, CROISSANT])).toEqual([
      expect.objectContaining({ sku: BREAD.sku }),
    ]);
  });

  it("ne dit rien d'une correction qui rend le livré égal au commandé", () => {
    const correction = correctionRecord({ departing: [{ sku: BREAD.sku, quantity: 80 }] });

    expect(correctedArticlesOf(correction, [BREAD])).toEqual([]);
  });
});
