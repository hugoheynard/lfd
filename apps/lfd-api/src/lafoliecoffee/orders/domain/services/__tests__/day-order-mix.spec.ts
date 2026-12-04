import type { DayOrderMixEntry } from "../../ports/day-order-mix.reader.js";
import { dayOrderMixOf } from "../day-order-mix.js";

const DAY = "2030-01-15";

function entry(over: Partial<DayOrderMixEntry> = {}): DayOrderMixEntry {
  return { method: "pickup", siteId: "site_a", pickupLabel: "Atelier", clientele: "pro", ...over };
}

describe("dayOrderMixOf", () => {
  it("garde une ligne de livraison à zéro quand personne n'est livré", () => {
    const view = dayOrderMixOf(DAY, []);
    expect(view.rows).toEqual([
      { kind: "delivery", counts: { pro: 0, public: 0, unknown: 0, total: 0 } },
    ]);
    expect(view.total.total).toBe(0);
  });

  it("range par point et par clientèle, la livraison en dernier", () => {
    const view = dayOrderMixOf(DAY, [
      entry(),
      entry({ clientele: "public" }),
      entry({ siteId: "site_b", pickupLabel: "Boutique" }),
      entry({ method: "delivery", siteId: null, pickupLabel: null, clientele: "public" }),
    ]);
    expect(view.rows.map((row) => (row.kind === "pickup" ? row.label : "livraison"))).toEqual([
      "Atelier",
      "Boutique",
      "livraison",
    ]);
    expect(view.rows[0]?.counts).toEqual({ pro: 1, public: 1, unknown: 0, total: 2 });
    expect(view.total).toEqual({ pro: 2, public: 2, unknown: 0, total: 4 });
  });

  it("garde une seule ligne pour un site dont le nom a changé", () => {
    const view = dayOrderMixOf(DAY, [entry(), entry({ pickupLabel: "Atelier renommé" })]);
    expect(view.rows).toHaveLength(2);
    expect(view.rows[0]?.counts.total).toBe(2);
  });

  it("compte à part la commande sans clientèle dite", () => {
    const view = dayOrderMixOf(DAY, [entry({ clientele: null })]);
    expect(view.total).toEqual({ pro: 0, public: 0, unknown: 1, total: 1 });
  });
});
