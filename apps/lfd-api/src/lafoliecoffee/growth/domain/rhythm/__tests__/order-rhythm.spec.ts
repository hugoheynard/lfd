import type { OrderRhythmQuery } from "@lfd/backoffice-contracts";

import { ActivityFamilyCatalog, UNKNOWN_ACTIVITY } from "../../../../activity-families/index.js";
import { orderRhythmOf, type PlacementTally } from "../order-rhythm.js";

const SPAN = { from: "2030-01-01", to: "2030-03-31" };
const ALL: OrderRhythmQuery = { period: "90", source: "client" };
const CATALOG = ActivityFamilyCatalog.rehydrate([
  { id: "resto", label: "Restaurants", prefixes: ["56.1"] },
]);

function tally(over: Partial<PlacementTally>): PlacementTally {
  return {
    companyId: "co_1",
    name: "Bistro",
    nafCode: "56.10A",
    day: "2030-01-08",
    hour: 16,
    orders: 1,
    ...over,
  };
}

const TALLIES = [
  tally({}),
  tally({ day: "2030-01-15", orders: 2 }),
  tally({ day: "2030-01-16", hour: 9 }),
  // Le même code, écrit sans point.
  tally({ companyId: "co_2", name: "Auberge", nafCode: "5610A", hour: 22 }),
  tally({ companyId: "co_3", name: "Sans code", nafCode: "", hour: 7 }),
];

describe("orderRhythmOf", () => {
  it("additionne les commandes par jour de semaine et par heure", () => {
    const view = orderRhythmOf(ALL, SPAN, TALLIES, CATALOG);
    expect(view.orders).toBe(6);
    // Deux mardis à 16 h : 1 + 2.
    expect(view.cells).toContainEqual({ weekday: 2, hour: 16, orders: 3 });
    expect(view.cells).toContainEqual({ weekday: 3, hour: 9, orders: 1 });
  });

  it("filtre par famille sans vider les choix du filtre", () => {
    const view = orderRhythmOf({ ...ALL, family: "resto" }, SPAN, TALLIES, CATALOG);
    expect(view.clients.map((client) => client.name).sort()).toEqual(["Auberge", "Bistro"]);
    expect(view.families).toContainEqual({ key: "resto", label: "Restaurants", clients: 2 });
    expect(view.families).toContainEqual({ ...UNKNOWN_ACTIVITY, clients: 1 });
  });

  it("filtre par code NAF, qu'il soit écrit avec ou sans point", () => {
    const view = orderRhythmOf({ ...ALL, naf: "56.10a" }, SPAN, TALLIES, CATALOG);
    expect(view.clients).toHaveLength(2);
    expect(view.nafCodes).toEqual([{ key: "5610A", label: "56.10A", clients: 2 }]);
  });

  it("donne l'heure médiane, comptée en commandes", () => {
    const view = orderRhythmOf(ALL, SPAN, TALLIES, CATALOG);
    expect(view.clients.find((client) => client.companyId === "co_1")).toMatchObject({
      usualHour: 16,
      orders: 4,
      lastOrderDay: "2030-01-16",
    });
  });
});
