import { outsideSettlementGroupsOf } from "../outside-settlement-groups.js";
import type { ShopTillOrderEntry } from "../shop-till-orders-report.js";

// Des jours comparés entre eux seulement, jamais à l'horloge (exception étroite du §5).
const entry = (over: Partial<ShopTillOrderEntry> = {}): ShopTillOrderEntry => ({
  mode: "shop_till",
  appName: null,
  day: "2026-11-21",
  siteId: "site_a",
  pickupLabel: "Boutique",
  totalCents: 1_000,
  handedOver: false,
  notCollected: false,
  ...over,
});

const app = (appName: string, totalCents = 1_000): ShopTillOrderEntry =>
  entry({ mode: "third_party_app", appName, totalCents });

describe("outsideSettlementGroupsOf — ventilé par mode", () => {
  it("range les trois modes dans l'ordre : au retrait, prépayé, application", () => {
    const groups = outsideSettlementGroupsOf([
      app("Uber Eats"),
      entry({ mode: "shop_till_prepaid", totalCents: 700 }),
      entry({ totalCents: 400 }),
    ]);

    expect(
      groups.map((group) => [group.mode, group.appName, group.rows[0]?.orderedTtcCents]),
    ).toEqual([
      ["shop_till", null, 400],
      ["shop_till_prepaid", null, 700],
      ["third_party_app", "Uber Eats", 1_000],
    ]);
  });

  it("regroupe une application par nom normalisé, casse et espaces de bord ignorés", () => {
    const groups = outsideSettlementGroupsOf([
      app("Uber Eats", 1_000),
      app(" uber eats ", 500),
      app("Uber Eats", 200),
    ]);

    expect(groups).toEqual([
      {
        mode: "third_party_app",
        appName: "Uber Eats",
        rows: [expect.objectContaining({ orderedTtcCents: 1_700, orderedCount: 3 })],
      },
    ]);
  });

  it("sépare deux applications, par ordre alphabétique", () => {
    const groups = outsideSettlementGroupsOf([app("Uber Eats"), app("Deliveroo")]);

    expect(groups.map((group) => group.appName)).toEqual(["Deliveroo", "Uber Eats"]);
  });

  it("n'attache aucun nom d'application aux deux modes de la caisse", () => {
    const groups = outsideSettlementGroupsOf([entry({ mode: "shop_till_prepaid", appName: "x" })]);

    expect(groups[0]?.appName).toBeNull();
  });

  it("ne rend aucun groupe sans commande", () => {
    expect(outsideSettlementGroupsOf([])).toEqual([]);
  });
});
