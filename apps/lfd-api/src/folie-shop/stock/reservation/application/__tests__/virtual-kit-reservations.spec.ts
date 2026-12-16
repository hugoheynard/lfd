import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";
import { VirtualKitUnavailableError } from "../../../kit/domain/errors/kit-errors.js";
import { InvalidStockQuantityError } from "../../../ledger/domain/errors/ledger-errors.js";
import { PlaceStockReservationsHandler } from "../place-stock-reservations.js";
import { reservationWorld } from "./reservation-doubles.js";

function world() {
  const w = reservationWorld();
  w.reservations.stock("o", "MUG", 5);
  w.reservations.stock("o", "TEE", 7, 1);
  const kits = new InMemoryVirtualKits().declare("BOX", { TEE: 2, MUG: 1 });
  const { reservations, locations, uow, ids, clock } = w;
  const handler = new PlaceStockReservationsHandler(reservations, locations, uow, ids, clock, kits);
  const place = (
    lines: Readonly<Record<string, number>>,
    audience: "internal" | "web" = "internal",
  ) =>
    handler.execute({
      holder: { type: "cart", id: "c1" },
      lines: Object.entries(lines).map(([itemRef, quantity]) => ({
        ...{ locationId: "o", itemRef, quantity },
      })),
      expiresAt: null,
      audience,
    });
  return { ...w, place };
}

describe("Réserver un kit virtuel", () => {
  it("pose une réservation par composant, dans l'ordre des SKU, rangées avec les autres lignes", async () => {
    const { place, log, reservations } = world();
    await place({ TEE: 1, BOX: 2 });
    expect(log.calls.filter((call) => call.startsWith("reservations.place"))).toEqual([
      "reservations.place:MUG",
      "reservations.place:TEE",
      "reservations.place:TEE",
    ]);
    expect(reservations.reservedAt("o", "MUG")).toBe(2);
    expect(reservations.reservedAt("o", "TEE")).toBe(5);
    expect([...reservations.rows.values()].map(({ itemRef }) => itemRef)).not.toContain("BOX");
  });

  it("un composant manque : le refus nomme le kit, ce qui manque, et combien de kits restent", async () => {
    const { place } = world();
    const refused = await place({ BOX: 4 }).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(VirtualKitUnavailableError);
    expect(String(refused)).toMatch(/« BOX ».*« En ligne ».*« TEE ».*que 3\./u);
  });

  it("pour le web, la sécurité de chaque composant compte", async () => {
    const { place, reservations } = world();
    reservations.stock("o", "TEE", 2, 1);
    await expect(place({ BOX: 1 }, "web")).rejects.toThrow(/que 0\./u);
    await expect(place({ BOX: 1 })).resolves.toBeUndefined();
  });

  it("une quantité fausse se dit du kit, pas d'un composant", async () => {
    const refused = await world()
      .place({ BOX: 0.5 })
      .catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(InvalidStockQuantityError);
    expect(String(refused)).toContain("« BOX »");
  });
});
