import {
  InvalidPreorderCapError,
  PreorderCapBelowReservedError,
  PreorderCapExceedsIncomingError,
  PreorderUnavailableError,
} from "../../errors/preorder-errors.js";
import { PreorderQuota } from "../preorder-quota.js";

const roof = (incoming: number, otherCaps = 0) => ({ warehouse: "Lyon", incoming, otherCaps });
const quota = (cap = 10, reserved = 4) =>
  PreorderQuota.rehydrate({ locationId: "o", sku: "TEE", cap, reserved });

describe("PreorderQuota — le contingent", () => {
  it("s'ouvre jusqu'à ce qui arrive, moins les autres contingents, jamais une pièce de plus", () => {
    const closed = PreorderQuota.closed("o", "TEE");
    expect(() => closed.setCap(8, roof(10, 3))).toThrow(PreorderCapExceedsIncomingError);
    expect(closed.setCap(7, roof(10, 3))).toEqual({ from: 0, to: 7 });
    expect(closed.setCap(7, roof(10, 3))).toBeNull();
  });

  it("se baisse même quand ce qui arrive a fondu, jamais sous les précommandes", () => {
    expect(quota().setCap(4, roof(0))).toEqual({ from: 10, to: 4 });
    expect(() => quota().setCap(3, roof(99))).toThrow(PreorderCapBelowReservedError);
    expect(() => quota().setCap(11, roof(10))).toThrow(PreorderCapExceedsIncomingError);
  });

  it.each([0, -1, 2.5, Number.NaN, 2_147_483_648])("refuse un plafond de %s", (cap) => {
    expect(() => quota(5, 0).setCap(cap, roof(99))).toThrow(InvalidPreorderCapError);
  });

  it("promet jusqu'au plafond, et rend la place d'une précommande relâchée", () => {
    const open = quota(5, 4);
    expect(() => {
      open.promise(2);
    }).toThrow("Il ne reste que 1");
    open.promise(1);
    expect(() => {
      open.promise(1);
    }).toThrow(PreorderUnavailableError);
    open.giveBack(3);
    expect([open.cap, open.reserved]).toEqual([5, 2]);
  });

  it("servir baisse le plafond avec le réservé : aucune place ne se rouvre", () => {
    const open = quota(5, 5);
    open.serve(3);
    expect([open.cap, open.reserved]).toEqual([2, 2]);
    expect(() => {
      open.promise(1);
    }).toThrow(PreorderUnavailableError);
    open.serve(2);
    expect(open.cap).toBe(0);
  });

  it("fermer descend aux précommandes, et refermer ne fait rien", () => {
    const open = quota();
    expect(open.close()).toEqual({ from: 10, to: 4 });
    expect(open.close()).toBeNull();
  });
});
