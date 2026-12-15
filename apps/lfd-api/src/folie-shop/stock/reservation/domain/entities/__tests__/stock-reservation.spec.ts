import { InvalidStockQuantityError } from "../../../../ledger/domain/errors/ledger-errors.js";
import {
  InvalidReservationHolderError,
  ReservationExpiryInPastError,
  ReservationNotDueError,
  ReservationNotLiveError,
} from "../../errors/reservation-errors.js";
import { StockReservation, type PlaceReservationInput } from "../stock-reservation.js";

const NOW = new Date(0);
const LATER = new Date(60_000);

function input(overrides: Partial<PlaceReservationInput> = {}): PlaceReservationInput {
  return {
    id: "r1",
    holder: { type: "cart", id: "c1" },
    locationId: "o",
    itemRef: "TSH-001-M",
    quantity: 2,
    expiresAt: LATER,
    ...overrides,
  };
}

describe("StockReservation", () => {
  it("naît vivante, au lot NONE par défaut, sans fin", () => {
    const reservation = StockReservation.place(input(), NOW);
    expect(reservation.toPersistence()).toMatchObject({
      state: "live",
      lotRef: "NONE",
      placedAt: NOW,
      endedAt: null,
      quantity: 2,
    });
  });

  it.each([0, -1, 1.5, 2_147_483_648])("refuse la quantité %p", (quantity) => {
    expect(() => StockReservation.place(input({ quantity }), NOW)).toThrow(
      InvalidStockQuantityError,
    );
  });

  it("refuse un détenteur sans identifiant", () => {
    expect(() => StockReservation.place(input({ holder: { type: "cart", id: "" } }), NOW)).toThrow(
      InvalidReservationHolderError,
    );
  });

  it("refuse une échéance qui n'est pas après la pose", () => {
    expect(() => StockReservation.place(input({ expiresAt: NOW }), NOW)).toThrow(
      ReservationExpiryInPastError,
    );
  });

  it("sans échéance, elle n'est jamais échue", () => {
    const reservation = StockReservation.place(input({ expiresAt: null }), NOW);
    expect(reservation.isDue(new Date(10 ** 12))).toBe(false);
    expect(() => reservation.expire(new Date(10 ** 12))).toThrow(ReservationNotDueError);
  });

  it("consommée, elle garde l'instant de sa fin et ne se termine plus", () => {
    const reservation = StockReservation.place(input(), NOW);
    reservation.consume(LATER);
    expect(reservation.toPersistence()).toMatchObject({ state: "consumed", endedAt: LATER });
    expect(() => reservation.release(LATER)).toThrow(ReservationNotLiveError);
    expect(() => reservation.expire(LATER)).toThrow(ReservationNotLiveError);
    expect(() => reservation.consume(LATER)).toThrow(ReservationNotLiveError);
  });

  it("n'expire qu'à son échéance", () => {
    const reservation = StockReservation.place(input(), NOW);
    expect(() => reservation.expire(new Date(LATER.getTime() - 1))).toThrow(ReservationNotDueError);
    reservation.expire(LATER);
    expect(reservation.state).toBe("expired");
  });

  it("relâchée, elle ne se consomme plus", () => {
    const reservation = StockReservation.place(input(), NOW);
    reservation.release(NOW);
    expect(() => reservation.consume(NOW)).toThrow(/déjà relâchée/u);
  });

  // La borne est inclusive : à l'instant exact de l'échéance, la réservation est échue.
  it("est échue la veille de rien, à l'instant exact, puis après — jamais avant", () => {
    const reservation = StockReservation.place(input(), NOW);
    expect(reservation.isDue(new Date(LATER.getTime() - 1))).toBe(false);
    expect(reservation.isDue(LATER)).toBe(true);
    expect(reservation.isDue(new Date(LATER.getTime() + 1))).toBe(true);
  });

  it("une expiration refusée avant l'échéance ne touche pas l'état", () => {
    const reservation = StockReservation.place(input(), NOW);
    expect(() => reservation.expire(NOW)).toThrow(ReservationNotDueError);
    expect(reservation.toPersistence()).toMatchObject({ state: "live", endedAt: null });
    reservation.consume(NOW);
    expect(reservation.state).toBe("consumed");
  });

  it("expire une seule fois, et garde le premier instant de fin", () => {
    const reservation = StockReservation.place(input(), NOW);
    reservation.expire(LATER);
    expect(() => reservation.expire(new Date(LATER.getTime() + 1))).toThrow(
      ReservationNotLiveError,
    );
    expect(() => reservation.consume(LATER)).toThrow(/échue et relâchée/u);
    expect(reservation.toPersistence()).toMatchObject({ state: "expired", endedAt: LATER });
  });

  it("relâchée deux fois, la seconde est refusée par l'agrégat", () => {
    const reservation = StockReservation.place(input(), NOW);
    reservation.release(NOW);
    expect(() => reservation.release(LATER)).toThrow(ReservationNotLiveError);
    expect(reservation.toPersistence().endedAt).toEqual(NOW);
  });

  it.each([
    { type: "", id: "c1" },
    { type: "cart", id: " " },
    { type: "ca rt", id: "c1" },
    { type: "cart", id: "c\t1" },
  ])("refuse le détenteur %j", (holder) => {
    expect(() => StockReservation.place(input({ holder }), NOW)).toThrow(
      InvalidReservationHolderError,
    );
  });

  it("accepte la quantité maximale et garde le lot nommé", () => {
    const reservation = StockReservation.place(
      input({ quantity: 2_147_483_647, lotRef: "LOT-9" }),
      NOW,
    );
    expect(reservation.toPersistence()).toMatchObject({ quantity: 2_147_483_647, lotRef: "LOT-9" });
  });

  it("se reconstitue à l'identique depuis son snapshot, état terminé compris", () => {
    const reservation = StockReservation.place(input(), NOW);
    reservation.release(LATER);
    const snapshot = reservation.toPersistence();
    const again = StockReservation.rehydrate(snapshot);
    expect(again.toPersistence()).toEqual(snapshot);
    expect(() => again.consume(LATER)).toThrow(ReservationNotLiveError);
  });
});
