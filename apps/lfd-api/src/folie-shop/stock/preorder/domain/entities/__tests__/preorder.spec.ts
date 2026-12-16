import { InvalidStockQuantityError } from "../../../../ledger/domain/errors/ledger-errors.js";
import {
  InvalidReservationHolderError,
  ReservationExpiryInPastError,
} from "../../../../reservation/domain/errors/reservation-errors.js";
import { PreorderEndedError } from "../../errors/preorder-errors.js";
import { Preorder } from "../preorder.js";

const now = new Date(1_000);
const place = (overrides: Partial<Parameters<typeof Preorder.place>[0]> = {}) =>
  Preorder.place(
    {
      ...{ id: "p-1", orderLineRef: "l-1", locationId: "o", sku: "TEE" },
      ...{ quantity: 3, expiresAt: null },
      ...overrides,
    },
    now,
  );

describe("Preorder — une précommande", () => {
  it("se sert en partie, garde son rang, puis se termine", () => {
    const preorder = place();
    expect(preorder.serve(2, now)).toBe(2);
    expect([preorder.state, preorder.waiting]).toEqual(["live", 1]);
    expect(preorder.serve(5, now)).toBe(1);
    expect(preorder.toPersistence()).toMatchObject({ state: "served", served: 3, endedAt: now });
    expect(preorder.waiting).toBe(0);
  });

  it("relâchée ou échue, elle ne rend que ce qu'elle attendait encore, une fois", () => {
    const preorder = place();
    preorder.serve(1, now);
    expect(preorder.release(now)).toBe(2);
    expect(() => preorder.release(now)).toThrow(PreorderEndedError);
    expect(() => preorder.expire(now)).toThrow(PreorderEndedError);
    expect(place().expire(now)).toBe(3);
  });

  it("est échue à l'instant de son échéance, jamais avant, et jamais sans", () => {
    const expiresAt = new Date(2_000);
    const preorder = place({ expiresAt });
    expect(preorder.isDue(new Date(1_999))).toBe(false);
    expect(preorder.isDue(expiresAt)).toBe(true);
    expect(place().isDue(new Date(8.64e15))).toBe(false);
  });

  it("refuse une ligne à espace, une quantité fausse et une échéance passée", () => {
    expect(() => place({ orderLineRef: "Jeanne Martin" })).toThrow(InvalidReservationHolderError);
    expect(() => place({ quantity: 0 })).toThrow(InvalidStockQuantityError);
    expect(() => place({ expiresAt: now })).toThrow(ReservationExpiryInPastError);
  });
});
