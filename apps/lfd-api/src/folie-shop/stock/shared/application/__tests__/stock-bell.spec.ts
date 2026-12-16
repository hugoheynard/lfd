import { statementWorld } from "../../../surplus/application/__tests__/statement-doubles.js";

const COUNT = {
  id: "c1",
  cause: "l'inventaire INV-2026-0001",
  link: "/folie-shop/stock/inventaires/c1",
};
const WAITING = [{ orderLineRef: "L-1", pieces: 2 }];

/** Régression : tous les avis ouvraient l'accueil de la Folie Shop, jamais l'écran du geste. */
describe("StockBell — chaque avis ouvre l'écran où l'on agit", () => {
  const linksOf = (ring: (bell: ReturnType<typeof statementWorld>["bell"]) => void) => {
    const world = statementWorld();
    ring(world.bell);
    return world.notifier.notices.map(({ link }) => link);
  };

  it("un transfert rendu au brouillon s'ouvre ; une commande en ligne renvoie à ce qui l'a constaté", () => {
    const holders = [
      { type: "transfer", id: "t1", name: "le transfert TR-2026-0001" },
      { type: "order_line", id: "L-1", name: "la ligne L-1" },
    ];
    expect(linksOf((bell) => bell.promiseReleased(COUNT, holders))).toEqual([
      "/folie-shop/stock/transferts/t1",
      "/folie-shop/stock/inventaires/c1",
    ]);
  });

  it("les précommandes ouvrent leurs contingents", () => {
    const quota = { locationId: "o1", sku: "FS-A", cap: 5, warehouseName: "Lyon" };
    expect(
      linksOf((bell) => {
        bell.preorderOverpromised({ quota, incoming: 2, touched: WAITING, day: "j" });
        bell.preordersUnserved({ id: "r1", reference: "MSKU-1" }, "FS-A", WAITING);
      }),
    ).toEqual(["/folie-shop/stock/precommandes", "/folie-shop/stock/precommandes"]);
  });

  it("une perte en route ouvre les pertes, que le droit de la valeur suffit à lire", () => {
    expect(
      linksOf((bell) => bell.transferLoss({ id: "t1", reference: "TR-2026-0001", pieces: 1 })),
    ).toEqual(["/folie-shop/stock/periode"]);
  });
});
