import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { reservationWorld } from "../../../reservation/application/__tests__/reservation-doubles.js";
import { StockReservation } from "../../../reservation/domain/entities/stock-reservation.js";
import { InvalidStockQuantityError } from "../../../ledger/domain/errors/ledger-errors.js";
import { StockLocationNotFoundError } from "../../../location/domain/errors/location-errors.js";
import { StockUnavailableError } from "../../../reservation/domain/errors/reservation-errors.js";
import { NotAnOnlineLocationError } from "../../domain/errors/allocation-errors.js";
import {
  MoveBetweenBinsCommand,
  MoveBetweenBinsHandler,
} from "../../../bin-move/application/move-between-bins.js";
import { SameBinError } from "../../../bin-move/domain/bin-move.js";
import { MoveAllocationCommand, MoveAllocationHandler } from "../move-allocation.js";
import { AllocationsOnHand } from "./allocation-doubles.js";

function world() {
  const stock = reservationWorld();
  const journal = new RecordingJournal();
  const intents = new OncePerIntent(new InMemoryGestureIntentLedger(), stock.clock);
  const allocate = new MoveAllocationHandler(
    stock.locations,
    stock.reservations,
    stock.values,
    new AllocationsOnHand(stock.reservations),
    stock.postings,
    journal,
    stock.uow,
    stock.ids,
    stock.clock,
    intents,
  );
  const bins = new MoveBetweenBinsHandler(
    stock.locations,
    stock.postings,
    journal,
    stock.uow,
    stock.ids,
    intents,
  );
  return { ...stock, journal, allocate, bins };
}

const command = (direction: "allocate" | "deallocate", quantity: number, key = "k") =>
  new MoveAllocationCommand(
    { onlineLocationId: "o", direction, lines: [{ binId: "w-gen", sku: "TEE", quantity }] },
    "staff",
    key,
  );

describe("MoveAllocationHandler", () => {
  it("alloue sur la même adresse, une seule fois par intention, et laisse un fait", async () => {
    const w = world();
    w.reservations.stock("w", "TEE", 5);
    const id = await w.allocate.execute(command("allocate", 5));
    expect(await w.allocate.execute(command("allocate", 5))).toBe(id);
    expect(w.postings.posted).toEqual([
      {
        source: { type: "allocation", id },
        lines: [
          {
            kind: "move",
            reason: "allocate",
            itemRef: "TEE",
            quantity: 5,
            from: { locationId: "w", binId: "w-gen" },
            to: { locationId: "o", binId: "w-gen" },
          },
        ],
      },
    ]);
    expect(w.journal.facts.map((fact) => fact.type)).toEqual(["folie_shop_stock.allocated"]);
    expect(w.journal.facts[0]?.payload).toMatchObject({ warehouseId: "w", movementSourceId: id });
  });

  it("verrouille la valeur avant de faire expirer l'échue, qui ne retient plus rien", async () => {
    const w = world();
    w.reservations.stock("o", "TEE", 2);
    w.reservations.seed(
      StockReservation.place(
        {
          id: "r",
          holder: { type: "cart", id: "c" },
          locationId: "o",
          itemRef: "TEE",
          quantity: 2,
          expiresAt: new Date(1),
        },
        new Date(0),
      ),
    );
    await expect(w.allocate.execute(command("deallocate", 2))).rejects.toThrow(
      StockUnavailableError,
    );
    w.clock.set(new Date(2));
    w.log.calls.length = 0;
    await w.allocate.execute(command("deallocate", 2, "k2"));
    expect(w.log.calls.slice(0, 3)).toEqual([
      "values.lockMany",
      "reservations.dueAt:TEE",
      "reservations.settle:TEE:expired",
    ]);
    expect(w.journal.facts.map((fact) => fact.type)).toEqual(["folie_shop_stock.deallocated"]);
  });

  it("refuse au-delà du disponible, toutes adresses sommées, en le disant", async () => {
    const w = world();
    w.reservations.stock("w", "TEE", 5);
    await expect(w.allocate.execute(command("allocate", 6))).rejects.toThrow(
      /« TEE ».*il n'en reste que 5/u,
    );
    expect(w.postings.posted).toEqual([]);
  });
});

/** Une réservation vivante de `quantity` pièces à `locationId`, échue à `expiresAt` si fourni. */
const holding = (locationId: string, quantity: number, expiresAt: Date | null = null) =>
  StockReservation.place(
    {
      id: `r-${locationId}`,
      holder: { type: "cart", id: "c" },
      locationId,
      itemRef: "TEE",
      quantity,
      expiresAt,
    },
    new Date(0),
  );

describe("MoveAllocationHandler — le disponible, au bord", () => {
  // On ne reprend pas une pièce promise à un panier : le disponible de l'en-ligne
  // est son physique moins son réservé (`plan-stock.md`, § 5.1).
  it("désalloue jusqu'au disponible de l'en-ligne, pas jusqu'à son physique", async () => {
    const w = world();
    w.reservations.stock("o", "TEE", 5);
    w.reservations.seed(holding("o", 3));
    await expect(w.allocate.execute(command("deallocate", 3))).rejects.toThrow(
      /« TEE ».*il n'en reste que 2/u,
    );
    expect(w.postings.posted).toEqual([]);
    expect(w.journal.facts).toEqual([]);
    await w.allocate.execute(command("deallocate", 2, "k2"));
    expect(w.postings.posted).toHaveLength(1);
    expect(w.reservations.reservedAt("o", "TEE")).toBe(3);
  });

  it("n'alloue pas ce qui est déjà réservé à l'entrepôt", async () => {
    const w = world();
    w.reservations.stock("w", "TEE", 5);
    w.reservations.seed(holding("w", 3));
    await expect(w.allocate.execute(command("allocate", 3))).rejects.toBeInstanceOf(
      StockUnavailableError,
    );
    await w.allocate.execute(command("allocate", 2, "k2"));
    expect(w.postings.posted).toHaveLength(1);
  });

  // L'échéance est inclusive : à l'instant même, la réservation ne retient plus.
  it.each([
    ["la veille de l'échéance", 4, false],
    ["l'instant même de l'échéance", 5, true],
    ["le lendemain de l'échéance", 6, true],
  ])("%s, la réservation échue %s", async (_when, now, frees) => {
    const w = world();
    w.reservations.stock("o", "TEE", 2);
    w.reservations.seed(holding("o", 2, new Date(5)));
    w.clock.set(new Date(now));
    const gesture = w.allocate.execute(command("deallocate", 2));
    if (frees) {
      await gesture;
      expect(w.reservations.reservedAt("o", "TEE")).toBe(0);
      expect(w.postings.posted).toHaveLength(1);
    } else {
      await expect(gesture).rejects.toBeInstanceOf(StockUnavailableError);
      expect(w.reservations.reservedAt("o", "TEE")).toBe(2);
      expect(w.postings.posted).toEqual([]);
    }
  });

  it("somme les adresses d'un même SKU avant de comparer au disponible", async () => {
    const w = world();
    w.reservations.stock("w", "TEE", 5);
    const lines = [
      { binId: "w-gen", sku: "TEE", quantity: 3 },
      { binId: "w-a1", sku: "TEE", quantity: 3 },
    ];
    await expect(
      w.allocate.execute(
        new MoveAllocationCommand(
          { onlineLocationId: "o", direction: "allocate", lines },
          "staff",
          "k",
        ),
      ),
    ).rejects.toThrow(/il n'en reste que 5/u);
    expect(w.postings.posted).toEqual([]);
  });

  it("un SKU à court refuse tout le geste, et nomme celui-là", async () => {
    const w = world();
    w.reservations.stock("w", "TEE", 5);
    w.reservations.stock("w", "CAP", 1);
    const lines = [
      { binId: "w-gen", sku: "TEE", quantity: 5 },
      { binId: "w-gen", sku: "CAP", quantity: 2 },
    ];
    await expect(
      w.allocate.execute(
        new MoveAllocationCommand(
          { onlineLocationId: "o", direction: "allocate", lines },
          "staff",
          "k",
        ),
      ),
    ).rejects.toThrow(/« CAP »/u);
    expect(w.postings.posted).toEqual([]);
    expect(w.journal.facts).toEqual([]);
  });

  it("un refus ne scelle pas l'intention : le même geste repassé, une fois le stock arrivé, passe", async () => {
    const w = world();
    w.reservations.stock("w", "TEE", 1);
    await expect(w.allocate.execute(command("allocate", 3))).rejects.toBeInstanceOf(
      StockUnavailableError,
    );
    w.reservations.stock("w", "TEE", 3);
    await w.allocate.execute(command("allocate", 3));
    expect(w.postings.posted).toHaveLength(1);
  });
});

describe("MoveAllocationHandler — ce qu'il refuse sans rien écrire", () => {
  const onLine = { binId: "w-gen", sku: "TEE", quantity: 1 };
  const gesture = (onlineLocationId: string, key = "k") =>
    new MoveAllocationCommand(
      { onlineLocationId, direction: "allocate", lines: [onLine] },
      "staff",
      key,
    );
  const untouched = (w: ReturnType<typeof world>) => {
    expect(w.postings.posted).toEqual([]);
    expect(w.journal.facts).toEqual([]);
  };

  // « Pour une boutique, faites un transfert » : l'entrepôt n'est pas une destination d'allocation.
  it("n'alloue qu'à un en-ligne", async () => {
    const w = world();
    w.reservations.stock("w", "TEE", 5);
    await expect(w.allocate.execute(gesture("w"))).rejects.toBeInstanceOf(NotAnOnlineLocationError);
    untouched(w);
  });

  it("refuse un emplacement inconnu", async () => {
    const w = world();
    await expect(w.allocate.execute(gesture("nope"))).rejects.toBeInstanceOf(
      StockLocationNotFoundError,
    );
    untouched(w);
  });

  it.each([0, -1, 1.5])("refuse la quantité %s", async (quantity) => {
    const w = world();
    w.reservations.stock("w", "TEE", 5);
    await expect(w.allocate.execute(command("allocate", quantity))).rejects.toBeInstanceOf(
      InvalidStockQuantityError,
    );
    untouched(w);
  });
});

describe("MoveBetweenBinsHandler", () => {
  const move = (toBinId: string) =>
    new MoveBetweenBinsCommand(
      { locationId: "o", lines: [{ sku: "TEE", fromBinId: "a", toBinId, quantity: 1 }] },
      "staff",
      `k-${toBinId}`,
    );

  it("range dans le même emplacement, et laisse un fait", async () => {
    const w = world();
    const id = await w.bins.execute(move("b"));
    expect(w.postings.posted[0]).toMatchObject({
      source: { type: "bin_move", id },
      lines: [
        { reason: "bin_move", from: { locationId: "o" }, to: { locationId: "o", binId: "b" } },
      ],
    });
    expect(w.journal.facts.map((fact) => fact.type)).toEqual(["folie_shop_stock.bins_moved"]);
  });

  it("refuse une ligne qui ne bouge pas", async () => {
    await expect(world().bins.execute(move("a"))).rejects.toThrow(SameBinError);
  });
});
