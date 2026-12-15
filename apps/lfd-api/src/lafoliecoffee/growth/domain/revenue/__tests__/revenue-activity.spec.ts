import { ActivityFamilyCatalog } from "../../../../activity-families/index.js";
import { revenueByActivity, type RevenueActivityTally } from "../revenue-activity.js";

const CATALOG = ActivityFamilyCatalog.rehydrate([
  { id: "hospitality", label: "Hôtellerie", prefixes: ["55"] },
  { id: "restaurant", label: "Restauration", prefixes: ["561", "562"] },
]);

const tally = (over: Partial<RevenueActivityTally>): RevenueActivityTally => ({
  period: "current",
  nafCode: "56.10A",
  orders: 1,
  revenueHtCents: 1_000,
  ...over,
});

describe("le CA pro par famille d'activité", () => {
  it("additionne les codes d'une même famille, période par période", () => {
    const shares = revenueByActivity(CATALOG, [
      tally({}),
      tally({ nafCode: "5621Z", orders: 2, revenueHtCents: 500 }),
      tally({ period: "previous", nafCode: "56.10C", revenueHtCents: 700 }),
    ]);
    expect(shares.find((share) => share.key === "restaurant")).toEqual({
      key: "restaurant",
      label: "Restauration",
      orders: 3,
      revenueHtCents: 1_500,
      previousRevenueHtCents: 700,
    });
  });

  it("range un code hors famille en « Autre », un code vide en « Non renseignée »", () => {
    const shares = revenueByActivity(CATALOG, [
      tally({ nafCode: "62.01Z", revenueHtCents: 300 }),
      tally({ nafCode: "", revenueHtCents: 200 }),
    ]);
    expect(shares.map((share) => [share.key, share.revenueHtCents])).toEqual([
      ["hospitality", 0],
      ["restaurant", 0],
      ["other", 300],
      ["unknown", 200],
    ]);
  });

  it("rend toutes les cases à zéro sans vente : l'assiette reste stable", () => {
    expect(revenueByActivity(CATALOG, []).map((share) => share.label)).toEqual([
      "Hôtellerie",
      "Restauration",
      "Autre activité",
      "Activité non renseignée",
    ]);
  });
});
