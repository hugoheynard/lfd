import type { StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";
import { StockLocationNotFoundError } from "../../../location/domain/errors/location-errors.js";
import { StockReservation } from "../../domain/entities/stock-reservation.js";
import {
  NoLiveReservationError,
  ReservationMismatchError,
  ReservationNotLiveError,
  StockUnavailableError,
} from "../../domain/errors/reservation-errors.js";
import {
  ConsumeStockReservationsCommand,
  ConsumeStockReservationsHandler,
} from "../consume-stock-reservations.js";
import {
  PlaceStockReservationsCommand,
  PlaceStockReservationsHandler,
  type ReservationRequest,
} from "../place-stock-reservations.js";
import {
  ReleaseStockReservationsCommand,
  ReleaseStockReservationsHandler,
} from "../release-stock-reservations.js";
import { SweepExpiredStockReservationsHandler } from "../sweep-expired-stock-reservations.js";
import { reservationWorld } from "./reservation-doubles.js";

type World = ReturnType<typeof reservationWorld>;

const CART = { type: "cart", id: "c1" };
const OTHER_CART = { type: "cart", id: "c2" };
const MINUTE = 60_000;

function place(
  world: World,
  lines: readonly ReservationRequest[],
  options: { holder?: typeof CART; audience?: "internal" | "web"; ttlMs?: number | null } = {},
): Promise<void> {
  const ttl = options.ttlMs === undefined ? 15 * MINUTE : options.ttlMs;
  const expiresAt = ttl === null ? null : new Date(world.clock.now().getTime() + ttl);
  return new PlaceStockReservationsHandler(
    world.reservations,
    world.locations,
    world.uow,
    world.ids,
    world.clock,
  ).execute(
    new PlaceStockReservationsCommand(
      options.holder ?? CART,
      lines,
      expiresAt,
      options.audience ?? "internal",
    ),
  );
}

function consume(world: World, lines: readonly StockPostingLine[], holder = CART): Promise<void> {
  return new ConsumeStockReservationsHandler(
    world.reservations,
    world.locations,
    world.values,
    world.postings,
    world.uow,
    world.clock,
  ).execute(new ConsumeStockReservationsCommand(holder, { type: "order", id: "o1" }, lines));
}

function release(world: World, holder = CART): Promise<void> {
  return new ReleaseStockReservationsHandler(world.reservations, world.uow, world.clock).execute(
    new ReleaseStockReservationsCommand(holder),
  );
}

function sweep(world: World): Promise<{ expired: number }> {
  return new SweepExpiredStockReservationsHandler(
    world.due,
    world.reservations,
    world.uow,
    world.clock,
  ).execute();
}

function sale(itemRef: string, quantity: number): StockPostingLine {
  return {
    kind: "exit",
    reason: "sale",
    itemRef,
    quantity,
    place: { locationId: "o", binId: "w-gen" },
  };
}

describe("PlaceStockReservationsHandler", () => {
  it("pose dans l'ordre des SKU et monte le réservé", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 3);
    world.reservations.stock("o", "SKU-B", 3);
    await place(world, [
      { locationId: "o", itemRef: "SKU-B", quantity: 1 },
      { locationId: "o", itemRef: "SKU-A", quantity: 2 },
    ]);
    expect(world.log.calls).toEqual([
      "reservations.dueAt:SKU-A",
      "reservations.place:SKU-A",
      "reservations.dueAt:SKU-B",
      "reservations.place:SKU-B",
    ]);
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(2);
    expect(world.reservations.reservedAt("o", "SKU-B")).toBe(1);
  });

  it("refuse au-delà du disponible, en nommant le lieu et le reste", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }]);
    await expect(
      place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], { holder: OTHER_CART }),
    ).rejects.toThrow(/« SKU-A » n'est plus disponible .* « En ligne » : il n'en reste que 0/u);
  });

  it("garde le stock de sécurité hors de portée du web, pas d'un transfert", async () => {
    const world = reservationWorld();
    world.reservations.stock("w", "SKU-A", 3, 2);
    await expect(
      place(world, [{ locationId: "w", itemRef: "SKU-A", quantity: 2 }], { audience: "web" }),
    ).rejects.toThrow(StockUnavailableError);
    await place(world, [{ locationId: "w", itemRef: "SKU-A", quantity: 3 }]);
    expect(world.reservations.reservedAt("w", "SKU-A")).toBe(3);
  });

  it("fait d'abord expirer les échues de la même ligne : le disponible affiché n'est pas refusé", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], { ttlMs: MINUTE });
    world.clock.advanceMs(MINUTE);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], {
      holder: OTHER_CART,
    });
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(1);
    expect([...world.reservations.rows.values()].map((row) => row.state)).toEqual([
      "expired",
      "live",
    ]);
  });

  it("rend 404 pour un emplacement inconnu, avant toute pose", async () => {
    const world = reservationWorld();
    await expect(
      place(world, [{ locationId: "nowhere", itemRef: "SKU-A", quantity: 1 }]),
    ).rejects.toThrow(StockLocationNotFoundError);
    expect(world.log.calls).toEqual([]);
  });
});

describe("ConsumeStockReservationsHandler", () => {
  it("verrouille la valeur, consomme, puis fait sortir les pièces", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 2);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 2 }]);
    world.log.calls.length = 0;
    await consume(world, [sale("SKU-A", 2)]);
    expect(world.log.calls).toEqual([
      "reservations.liveOf",
      "values.lockMany",
      "reservations.settle:SKU-A:consumed",
      "postings.post",
    ]);
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(0);
    expect(world.postings.posted).toHaveLength(1);
  });

  it("refuse quand le détenteur n'a plus rien de vivant", async () => {
    const world = reservationWorld();
    await expect(consume(world, [sale("SKU-A", 1)])).rejects.toThrow(NoLiveReservationError);
  });

  it("refuse des sorties qui ne disent pas la quantité réservée, sans rien consommer", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 2);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 2 }]);
    await expect(consume(world, [sale("SKU-A", 1)])).rejects.toThrow(ReservationMismatchError);
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(2);
    expect(world.postings.posted).toEqual([]);
  });

  it("refuse quand le balayage a gagné la réservation entre la lecture et l'écriture", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    const raced = StockReservation.place(
      { id: "r1", holder: CART, locationId: "o", itemRef: "SKU-A", quantity: 1, expiresAt: null },
      world.clock.now(),
    );
    world.reservations.seed(raced);
    world.reservations.afterLiveOf = () => {
      world.reservations.endBehindTheScenes("r1", "expired");
    };
    await expect(consume(world, [sale("SKU-A", 1)])).rejects.toThrow(
      new ReservationNotLiveError("SKU-A", "« cart c1 »", "expired"),
    );
    expect(world.postings.posted).toEqual([]);
  });
});

describe("ReleaseStockReservationsHandler", () => {
  it("relâche les vivantes du détenteur, et rejouée ne rend rien deux fois", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 3);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 2 }]);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], {
      holder: OTHER_CART,
    });
    await release(world);
    await release(world);
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(1);
  });
});

describe("SweepExpiredStockReservationsHandler", () => {
  it("fait expirer les échues seulement, une par une", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 3);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], { ttlMs: MINUTE });
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], {
      holder: OTHER_CART,
      ttlMs: null,
    });
    world.clock.advanceMs(MINUTE);
    expect(await sweep(world)).toEqual({ expired: 1 });
    expect(await sweep(world)).toEqual({ expired: 0 });
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(1);
  });
});
