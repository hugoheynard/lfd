import { sellThrough } from "../sell-through.js";

const SKUS = new Set(["S", "M"]);
const MONDAYS = ["2026-12-21", "2026-12-28", "2027-01-04"];
const row = (sku: string, monday: string, pieces: number) => ({ sku, monday, pieces });

describe("L'écoulement", () => {
  it("rien de vendu, rien de reçu : aucune part, pas zéro", () => {
    const flow = sellThrough(SKUS, MONDAYS, [], []);
    expect([flow.permille, flow.weeks.map(({ permille }) => permille)]).toEqual([
      null,
      [null, null, null],
    ]);
  });

  it("cumule semaine après semaine ; le reçu d'avant la vente compte dès la première", () => {
    const flow = sellThrough(
      SKUS,
      MONDAYS,
      [row("S", "2026-12-21", 10), row("M", "2027-01-04", 20), row("X", "2026-12-21", 99)],
      [row("S", "2026-11-02", 30), row("M", "2026-12-28", 10)],
    );
    expect(flow.weeks).toEqual([
      ...[
        { monday: "2026-12-21", label: "2026-W52", sold: 10, soldToDate: 10, receivedToDate: 30 },
        { monday: "2026-12-28", label: "2026-W53", sold: 0, soldToDate: 10, receivedToDate: 40 },
        { monday: "2027-01-04", label: "2027-W01", sold: 20, soldToDate: 30, receivedToDate: 40 },
      ].map((week, index) => ({ ...week, permille: [333, 250, 750][index] })),
    ]);
    expect([flow.sold, flow.received, flow.permille]).toEqual([30, 40, 750]);
  });

  it("avant la première vente, dit ce qui est déjà reçu", () => {
    const flow = sellThrough(SKUS, [], [], [row("S", "2026-11-02", 30)]);
    expect(flow).toEqual({ sold: 0, received: 30, permille: 0, weeks: [] });
  });

  it("dépasse mille quand on vend du stock d'avant", () => {
    const flow = sellThrough(
      SKUS,
      MONDAYS,
      [row("S", "2026-12-21", 30)],
      [row("S", "2026-12-21", 20)],
    );
    expect(flow.permille).toBe(1500);
  });
});
