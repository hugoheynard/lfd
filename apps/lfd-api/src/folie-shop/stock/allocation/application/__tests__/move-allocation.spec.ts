import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { StockOnHandReader, type StockOnHand } from "../../../channels/stock-on-hand.reader.js";
import {
  reservationWorld,
  type InMemoryStockReservations,
} from "../../../reservation/application/__tests__/reservation-doubles.js";
import { StockReservation } from "../../../reservation/domain/entities/stock-reservation.js";
import { StockUnavailableError } from "../../../reservation/domain/errors/reservation-errors.js";
import {
  MoveBetweenBinsCommand,
  MoveBetweenBinsHandler,
} from "../../../bin-move/application/move-between-bins.js";
import { SameBinError } from "../../../bin-move/domain/bin-move.js";
import { MoveAllocationCommand, MoveAllocationHandler } from "../move-allocation.js";

/** Le disponible calculé sur les soldes doublés, comme la base le calcule sur les siens. */
class AllocationsOnHand extends StockOnHandReader {
  constructor(private readonly reservations: InMemoryStockReservations) {
    super();
  }

  onHandOf(skus: readonly string[]): Promise<ReadonlyMap<string, readonly StockOnHand[]>> {
    const at = (sku: string) =>
      ["w", "o"].flatMap((locationId): readonly StockOnHand[] => {
        const row = this.reservations.allocations.get(`${locationId}|${sku}|NONE`);
        return row === undefined
          ? []
          : [
              {
                sku,
                locationId,
                locationName: locationId,
                locationKind: locationId === "w" ? "warehouse" : "online",
                onHand: row.onHand,
                reserved: row.reserved,
                available: row.onHand - row.reserved,
              },
            ];
      });
    return Promise.resolve(new Map(skus.map((sku) => [sku, at(sku)])));
  }
}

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
