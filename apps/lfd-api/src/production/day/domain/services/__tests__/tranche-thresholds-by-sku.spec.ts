import { ProductionTrancheSettings } from "../../entities/production-tranche-settings.js";
import type { DueNeed, SkuNeeds } from "../production-tranches.js";
import { trancheThresholdsBySku } from "../tranche-thresholds-by-sku.js";

const CROISSANT: SkuNeeds<DueNeed> = {
  sku: "CRO",
  productName: "Croissant",
  total: 10,
  thresholds: [{ kind: "deadline", before: "06:40", quantity: 10, cumulative: 10 }],
};

describe("trancheThresholdsBySku — les seuils de chaque SKU, rangés par le réglage", () => {
  it("range les besoins dans les tranches fixes posées", () => {
    const ranged = trancheThresholdsBySku(
      [CROISSANT],
      ProductionTrancheSettings.set("fixed", ["07:00", "05:00"], []),
    );

    expect(ranged.get("CRO")).toEqual([
      { kind: "deadline", before: "05:00", quantity: 10, cumulative: 10 },
    ]);
  });

  it("sans réglage posé, prend les réglages par défaut : une seule tranche, la journée", () => {
    const ranged = trancheThresholdsBySku([CROISSANT], null);

    expect(ranged.get("CRO")).toEqual(
      trancheThresholdsBySku([CROISSANT], ProductionTrancheSettings.defaults()).get("CRO"),
    );
  });

  it("en mode calculé, ignore les heures fixes et rend les besoins tels quels", () => {
    const ranged = trancheThresholdsBySku(
      [CROISSANT],
      ProductionTrancheSettings.set("computed", [], []),
    );

    expect(ranged.get("CRO")).toEqual(CROISSANT.thresholds);
  });

  it("en mode vagues, range exactement comme le mode fixe sur les heures de début", () => {
    const needs: SkuNeeds<DueNeed> = {
      sku: "BAG",
      productName: "Baguette",
      total: 18,
      thresholds: [
        { kind: "deadline", before: "04:30", quantity: 2, cumulative: 2 },
        { kind: "deadline", before: "06:40", quantity: 10, cumulative: 12 },
        { kind: "deadline", before: "13:15", quantity: 3, cumulative: 15 },
        { kind: "undated", before: null, quantity: 3, cumulative: 18 },
      ],
    };
    const waves = trancheThresholdsBySku(
      [needs],
      ProductionTrancheSettings.set(
        "waves",
        ["09:00"],
        [
          { label: "Après-midi", startsAt: "12:00" },
          { label: "Matin", startsAt: "05:00" },
        ],
      ),
    );
    const fixed = trancheThresholdsBySku(
      [needs],
      ProductionTrancheSettings.set("fixed", ["05:00", "12:00"], []),
    );

    expect(waves.get("BAG")).toEqual(fixed.get("BAG"));
    expect(waves.get("BAG")?.map(({ kind, before }) => [kind, before])).toEqual([
      ["before_first", "05:00"],
      ["deadline", "05:00"],
      ["deadline", "12:00"],
      ["undated", null],
    ]);
  });
});
