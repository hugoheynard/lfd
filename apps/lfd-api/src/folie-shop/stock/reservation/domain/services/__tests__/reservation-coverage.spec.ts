import type { StockPostingLine } from "../../../../ledger/domain/stock-posting-line.js";
import { StockReservation } from "../../entities/stock-reservation.js";
import { ReservationMismatchError } from "../../errors/reservation-errors.js";
import { assertLinesCoverReservations } from "../reservation-coverage.js";

const NOW = new Date(0);
const nameOf = (id: string): string => `lieu ${id}`;

function reserved(itemRef: string, quantity: number, locationId = "w"): StockReservation {
  return StockReservation.place(
    {
      id: `r-${itemRef}`,
      holder: { type: "transfer", id: "t1" },
      locationId,
      itemRef,
      quantity,
      expiresAt: null,
    },
    NOW,
  );
}

function sale(itemRef: string, quantity: number, binId = "w-gen"): StockPostingLine {
  return { kind: "exit", reason: "sale", itemRef, quantity, place: { locationId: "w", binId } };
}

describe("assertLinesCoverReservations", () => {
  it("admet une ligne qui sort de plusieurs adresses", () => {
    expect(() =>
      assertLinesCoverReservations(
        [reserved("A", 3)],
        [sale("A", 1, "w-a1"), sale("A", 2, "w-gen")],
        nameOf,
      ),
    ).not.toThrow();
  });

  it("compte l'origine d'un déplacement, pas son arrivée au transit", () => {
    const shipped: StockPostingLine = {
      kind: "move",
      reason: "transfer_out",
      itemRef: "A",
      quantity: 3,
      from: { locationId: "w", binId: "w-gen" },
      to: { locationId: "transit", binId: "TRANSIT" },
    };
    expect(() => assertLinesCoverReservations([reserved("A", 3)], [shipped], nameOf)).not.toThrow();
  });

  it("refuse une sortie plus courte que la réservation, en nommant le lieu", () => {
    expect(() => assertLinesCoverReservations([reserved("A", 3)], [sale("A", 2)], nameOf)).toThrow(
      /3 « A » sont réservés à « lieu w », et 2 en sortiraient/u,
    );
  });

  it("refuse une sortie d'un article qui n'est pas réservé", () => {
    expect(() =>
      assertLinesCoverReservations([reserved("A", 1)], [sale("A", 1), sale("B", 1)], nameOf),
    ).toThrow(ReservationMismatchError);
  });

  it("refuse une réservation d'un autre emplacement que la sortie", () => {
    expect(() =>
      assertLinesCoverReservations([reserved("A", 1, "o")], [sale("A", 1)], nameOf),
    ).toThrow(ReservationMismatchError);
  });
});
