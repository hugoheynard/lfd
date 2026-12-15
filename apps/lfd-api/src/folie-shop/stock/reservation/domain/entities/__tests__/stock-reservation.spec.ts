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
});
