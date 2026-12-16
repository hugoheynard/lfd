import type { StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";
import { StockLocationNotFoundError } from "../../../location/domain/errors/location-errors.js";
import { DueStockReservations } from "../../domain/ports/due-stock-reservations.js";
import { StockReservation } from "../../domain/entities/stock-reservation.js";
import {
  NoLiveReservationError,
  ReservationExpiryInPastError,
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
import {
  RESERVATION_SWEEP_BATCH,
  SweepExpiredStockReservationsHandler,
} from "../sweep-expired-stock-reservations.js";
import { reservationWorld } from "./reservation-doubles.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

/** Une liste d'échues figée : la lecture du balayage, périmée au moment où il écrit. */
class StaleDueStockReservations extends DueStockReservations {
  constructor(private readonly ids: readonly string[]) {
    super();
  }

  list(): Promise<readonly string[]> {
    return Promise.resolve(this.ids);
  }
}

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
    new InMemoryVirtualKits(),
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

describe("bornes et refus des réservations", () => {
  it("une pose sans échéance à venir est refusée avant toute écriture", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 2);
    await expect(
      place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], { ttlMs: 0 }),
    ).rejects.toThrow(ReservationExpiryInPastError);
    expect(world.reservations.rows.size).toBe(0);
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(0);
    expect(world.log.calls).toEqual([]);
  });

  it("un refus de disponible n'écrit rien pour la ligne refusée", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    await expect(
      place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 2 }]),
    ).rejects.toBeInstanceOf(StockUnavailableError);
    expect(world.reservations.rows.size).toBe(0);
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(0);
  });

  // Les lignes se tentent dans l'ordre des SKU, quel que soit l'ordre demandé :
  // c'est ce qui évite l'interblocage de deux paniers croisés.
  it("tente les lignes dans l'ordre des SKU même quand la dernière est celle qui échoue", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    world.reservations.stock("o", "SKU-B", 0);
    await expect(
      place(world, [
        { locationId: "o", itemRef: "SKU-B", quantity: 1 },
        { locationId: "o", itemRef: "SKU-A", quantity: 1 },
      ]),
    ).rejects.toBeInstanceOf(StockUnavailableError);
    expect(world.log.calls.filter((call) => call.startsWith("reservations.place"))).toEqual([
      "reservations.place:SKU-A",
      "reservations.place:SKU-B",
    ]);
  });

  it("n'expire pas les échues d'un autre emplacement du même article", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    world.reservations.stock("w", "SKU-A", 1);
    await place(world, [{ locationId: "w", itemRef: "SKU-A", quantity: 1 }], { ttlMs: MINUTE });
    world.clock.advanceMs(MINUTE);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], {
      holder: OTHER_CART,
    });
    expect(world.reservations.reservedAt("w", "SKU-A")).toBe(1);
    expect([...world.reservations.rows.values()].map((row) => row.state)).toEqual(["live", "live"]);
  });

  it("une échue encore vivante d'avant l'échéance ne se libère pas : la veille, elle pèse", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], { ttlMs: MINUTE });
    world.clock.advanceMs(MINUTE - 1);
    await expect(
      place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], { holder: OTHER_CART }),
    ).rejects.toBeInstanceOf(StockUnavailableError);
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(1);
  });

  // La sécurité web se teste au pied de la limite : 3 en stock, 2 gardés,
  // une seule pièce est à la portée du web — et la suivante ne l'est plus.
  it("le web passe pile jusqu'à la sécurité, pas une pièce de plus", async () => {
    const world = reservationWorld();
    world.reservations.stock("w", "SKU-A", 3, 2);
    await place(world, [{ locationId: "w", itemRef: "SKU-A", quantity: 1 }], { audience: "web" });
    await expect(
      place(world, [{ locationId: "w", itemRef: "SKU-A", quantity: 1 }], {
        audience: "web",
        holder: OTHER_CART,
      }),
    ).rejects.toBeInstanceOf(StockUnavailableError);
    await place(world, [{ locationId: "w", itemRef: "SKU-A", quantity: 2 }], {
      audience: "internal",
      holder: OTHER_CART,
    });
    expect(world.reservations.reservedAt("w", "SKU-A")).toBe(3);
  });
});

describe("consommation : le détenteur et l'ordre", () => {
  it("ne consomme que les réservations du détenteur nommé", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 3);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }]);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 2 }], {
      holder: OTHER_CART,
    });
    await consume(world, [sale("SKU-A", 1)]);
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(2);
    expect([...world.reservations.rows.values()].map((row) => row.state)).toEqual([
      "consumed",
      "live",
    ]);
  });

  it("verrouille la valeur des articles dans l'ordre des SKU, sans doublon", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 2);
    world.reservations.stock("o", "SKU-B", 1);
    world.reservations.stock("w", "SKU-A", 1);
    await place(world, [
      { locationId: "o", itemRef: "SKU-B", quantity: 1 },
      { locationId: "o", itemRef: "SKU-A", quantity: 1 },
      { locationId: "w", itemRef: "SKU-A", quantity: 1 },
    ]);
    await consume(world, [
      sale("SKU-B", 1),
      sale("SKU-A", 1),
      {
        kind: "exit",
        reason: "sale",
        itemRef: "SKU-A",
        quantity: 1,
        place: { locationId: "w", binId: "w-gen" },
      },
    ]);
    expect(world.values.lockOrders).toEqual([["SKU-A", "SKU-B"]]);
  });

  it("refuse une sortie d'un article non réservé, sans rien consommer ni sortir", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }]);
    await expect(consume(world, [sale("SKU-A", 1), sale("SKU-C", 1)])).rejects.toBeInstanceOf(
      ReservationMismatchError,
    );
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(1);
    expect(world.postings.posted).toEqual([]);
    expect(world.log.calls.some((call) => call.startsWith("reservations.settle"))).toBe(false);
  });

  it("une consommation rejouée est refusée : plus rien de vivant, plus de sortie", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }]);
    await consume(world, [sale("SKU-A", 1)]);
    await expect(consume(world, [sale("SKU-A", 1)])).rejects.toBeInstanceOf(NoLiveReservationError);
    expect(world.postings.posted).toHaveLength(1);
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(0);
  });
});

describe("relâche : rejeu et croisement", () => {
  it("relâcher un détenteur sans rien de vivant n'est pas une faute et n'écrit rien", async () => {
    const world = reservationWorld();
    await release(world);
    expect(world.log.calls).toEqual(["reservations.liveOf"]);
  });

  it("ne touche pas aux réservations d'un autre détenteur", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 2);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }]);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], {
      holder: OTHER_CART,
    });
    await release(world);
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(1);
    expect([...world.reservations.rows.values()].find((row) => row.holder.id === "c2")?.state).toBe(
      "live",
    );
  });

  it("ne rend pas ce qu'une consommation a déjà pris, même si elle passe entre la lecture et l'écriture", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 2);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }]);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], {
      holder: OTHER_CART,
    });
    world.reservations.afterLiveOf = () => {
      world.reservations.endBehindTheScenes("rs_000001", "consumed");
    };
    await release(world);
    // Le double ne rend pas le réservé de la transition adverse : seul le nôtre
    // aurait pu le baisser, et la condition `live` l'en empêche.
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(2);
    expect(world.reservations.rows.get("rs_000001")?.state).toBe("consumed");
  });
});

describe("balayage : bornes, plafond, croisements", () => {
  // L'échéance est inclusive : la veille (1 ms avant) ne balaie rien, le jour même balaie.
  it("n'expire rien 1 ms avant l'échéance, expire à l'instant exact", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], { ttlMs: MINUTE });
    world.clock.advanceMs(MINUTE - 1);
    expect(await sweep(world)).toEqual({ expired: 0 });
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(1);
    world.clock.advanceMs(1);
    expect(await sweep(world)).toEqual({ expired: 1 });
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(0);
  });

  it("plafonne un passage à 500 et le suivant reprend le reste", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 600);
    for (let index = 0; index < RESERVATION_SWEEP_BATCH + 1; index += 1) {
      world.reservations.seed(
        StockReservation.place(
          {
            id: `due-${String(index)}`,
            holder: { type: "cart", id: `c${String(index)}` },
            locationId: "o",
            itemRef: "SKU-A",
            quantity: 1,
            expiresAt: new Date(MINUTE),
          },
          world.clock.now(),
        ),
      );
    }
    world.clock.advanceMs(MINUTE);
    expect(RESERVATION_SWEEP_BATCH).toBe(500);
    expect(await sweep(world)).toEqual({ expired: 500 });
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(1);
    expect(await sweep(world)).toEqual({ expired: 1 });
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(0);
  });

  // La liste lue par le balayage est périmée dès qu'un autre geste passe :
  // la réservation relâchée entre-temps ne compte pas et ne rend rien deux fois.
  it("ne compte pas une réservation qu'une relâche a terminée après la liste", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], { ttlMs: MINUTE });
    await release(world);
    world.clock.advanceMs(MINUTE);
    const stale = new StaleDueStockReservations(["rs_000001", "inconnue"]);
    const report = await new SweepExpiredStockReservationsHandler(
      stale,
      world.reservations,
      world.uow,
      world.clock,
    ).execute();
    expect(report).toEqual({ expired: 0 });
    expect(world.reservations.rows.get("rs_000001")?.state).toBe("released");
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(0);
  });

  it("ne fait pas expirer une réservation sans échéance", async () => {
    const world = reservationWorld();
    world.reservations.stock("o", "SKU-A", 1);
    await place(world, [{ locationId: "o", itemRef: "SKU-A", quantity: 1 }], { ttlMs: null });
    world.clock.advanceMs(365 * 24 * 60 * MINUTE);
    const report = await new SweepExpiredStockReservationsHandler(
      new StaleDueStockReservations(["rs_000001"]),
      world.reservations,
      world.uow,
      world.clock,
    ).execute();
    expect(report).toEqual({ expired: 0 });
    expect(world.reservations.reservedAt("o", "SKU-A")).toBe(1);
  });
});
