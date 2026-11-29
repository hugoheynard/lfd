import { undeliveredGoodsOf } from "../undelivered-goods.js";

/** Le sort de la marchandise d'une commande qui ne partira jamais, selon son jour. */
describe("undeliveredGoodsOf", () => {
  it.each([
    ["aujourd'hui", "2030-03-12", "returned_to_stock"],
    ["à venir", "2030-03-13", "returned_to_stock"],
    ["passé", "2030-03-11", "set_aside"],
    ["passé d'un mois", "2030-02-28", "set_aside"],
  ] as const)("un jour de service %s → %s", (_, serviceDay, goods) => {
    expect(undeliveredGoodsOf(serviceDay, "2030-03-12")).toBe(goods);
  });
});
