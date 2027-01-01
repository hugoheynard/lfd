import { FrozenOrderMissingError, frozenOf } from "../collectable-order-frozen.js";
import { order } from "./collection-fixtures.js";

describe("le détail figé d'un bon", () => {
  it("se rend tel que lu pour un bon sans facture", () => {
    const uninvoiced = order("c_1");
    expect(frozenOf(uninvoiced)).toBe(uninvoiced.frozen);
  });

  it("refuse un bon facturé, plutôt que de lui calculer un montant", () => {
    expect(() => frozenOf(order("c_1", { frozen: null }))).toThrow(FrozenOrderMissingError);
  });
});
