import { gestureTierQuantitiesOf, tierQuantitiesOf } from "../supplement-basis.js";

/**
 * **Le palier du geste** (`plan-geste-commercial.md`, § 2.3) : ce qui était
 * remis avant la revue, la demande ne s'y ajoute pas.
 */
describe("gestureTierQuantitiesOf", () => {
  it("l'exemple du plan : 40 remis, 6 en geste, 5 en plus → 40 et 45", () => {
    const handedOver = [{ sku: "CRO", quantity: 40, saleUnit: "piece" as const }];

    expect(gestureTierQuantitiesOf(handedOver, [{ sku: "CRO", quantity: 6 }]).get("CRO")).toBe(40);
    expect(tierQuantitiesOf(handedOver, [{ sku: "CRO", quantity: 5 }]).get("CRO")).toBe(45);
  });

  it("additionne l'origine et les compléments des revues précédentes", () => {
    const handedOver = [
      { sku: "CRO", quantity: 30, saleUnit: "piece" as const },
      { sku: "CRO", quantity: 4, saleUnit: "piece" as const },
    ];

    expect(gestureTierQuantitiesOf(handedOver, [{ sku: "CRO", quantity: 2 }]).get("CRO")).toBe(34);
  });

  it("ignore une autre unité et un autre article", () => {
    const handedOver = [
      { sku: "CRO", quantity: 500, saleUnit: "weight" as const },
      { sku: "PAI", quantity: 12, saleUnit: "piece" as const },
    ];

    const tiers = gestureTierQuantitiesOf(handedOver, [{ sku: "CRO", quantity: 2 }]);

    expect(tiers.has("CRO")).toBe(false);
    expect(tiers.has("PAI")).toBe(false);
  });

  it("suit l'unité de la demande", () => {
    const handedOver = [{ sku: "PAIN", quantity: 1_200, saleUnit: "weight" as const }];

    const tiers = gestureTierQuantitiesOf(handedOver, [
      { sku: "PAIN", quantity: 300, saleUnit: "weight" },
    ]);

    expect(tiers.get("PAIN")).toBe(1_200);
  });
});
