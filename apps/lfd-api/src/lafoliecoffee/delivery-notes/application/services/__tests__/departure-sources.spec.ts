import { departingGesture } from "../../../domain/services/__tests__/departing-gesture.fixture.js";
import { TechnicalError } from "../../../../../platform/shared/errors/app-error.js";
import { InMemoryShortfallDecisions } from "../../__tests__/delivery-note-doubles.js";
import {
  FixedFrozenAdjustments,
  NoDeliveredCorrections,
  departureSourcesOf,
} from "../../__tests__/departure-doubles.js";
import { RULES } from "../../__tests__/delivered-correction-doubles.js";
import { DepartureSourcesConflictError } from "../departure-sources.js";

/**
 * L'entrée unique des trois écrivains du bon (`le-pointage-et-les-rattrapages.md`) : la décision de départ, ou le livré corrigé avec les règles de la
 * commande — jamais les deux.
 */

function scene() {
  const decisions = new InMemoryShortfallDecisions();
  const corrections = new NoDeliveredCorrections();
  const adjustments = new FixedFrozenAdjustments();
  return {
    decisions,
    corrections,
    adjustments,
    sources: departureSourcesOf(decisions, corrections, adjustments),
  };
}

describe("DepartureSources", () => {
  it("sans correction, rend les décisions telles quelles", async () => {
    const { decisions, sources } = scene();
    decisions.decided.set("ord_1", {
      departing: [{ sku: "CRO", quantity: 6 }],
      adjustments: RULES,
    });

    const of = await sources.of(["ord_1", "ord_2"]);

    expect([...of.keys()]).toEqual(["ord_1"]);
  });

  it("un livré corrigé part avec les règles figées de sa commande", async () => {
    const { corrections, adjustments, sources } = scene();
    corrections.live.set("ord_2", {
      departing: [{ sku: "CRO", quantity: 3 }],
      gestures: [],
    });
    adjustments.byOrder.set("ord_2", RULES);

    const of = await sources.of(["ord_1", "ord_2"]);

    expect(of.get("ord_2")).toEqual({
      departing: [{ sku: "CRO", quantity: 3 }],
      adjustments: RULES,
    });
    expect(of.has("ord_1")).toBe(false);
  });

  it("🔴 ses gestes commerciaux partent avec lui : sans eux, une réécriture rendrait le plein tarif", async () => {
    const { corrections, adjustments, sources } = scene();
    const departing = [{ sku: "CRO", quantity: 3 }];
    corrections.live.set("ord_2", { departing, gestures: [departingGesture()] });
    adjustments.byOrder.set("ord_2", RULES);

    expect((await sources.of(["ord_2"])).get("ord_2")).toEqual({
      departing,
      adjustments: RULES,
      gestures: [departingGesture()],
    });
  });

  it("une commande qui porte les deux est une erreur technique, qui la nomme", async () => {
    const { decisions, corrections, adjustments, sources } = scene();
    decisions.decided.set("ord_1", {
      departing: [{ sku: "CRO", quantity: 6 }],
      adjustments: RULES,
    });
    corrections.live.set("ord_1", {
      departing: [{ sku: "CRO", quantity: 3 }],
      gestures: [],
    });
    adjustments.byOrder.set("ord_1", RULES);

    const error = await sources.of(["ord_1"]).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(DepartureSourcesConflictError);
    expect(error).toBeInstanceOf(TechnicalError);
    expect(error instanceof Error ? error.message : "").toContain("ord_1");
  });
});
