import { reservationWorld } from "../../../reservation/application/__tests__/reservation-doubles.js";
import { InMemoryBinStock } from "../../../availability/application/__tests__/availability-doubles.js";
import { StockLocationNotFoundError } from "../../../location/domain/errors/location-errors.js";
import { StockReservation } from "../../../reservation/domain/entities/stock-reservation.js";
import { NotAnOnlineLocationError } from "../../domain/errors/allocation-errors.js";
import { ProposeAllocationHandler, ProposeAllocationQuery } from "../propose-allocation.js";
import { AllocationsOnHand } from "./allocation-doubles.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

const level = (locationId: string, binCode: string, sku: string, quantity: number) => ({
  sku,
  locationId,
  binId: `b-${binCode}`,
  binCode,
  quantity,
});

function world() {
  const stock = reservationWorld();
  const bins = new InMemoryBinStock();
  bins.levels.push(
    level("w", "A-1", "TEE", 3),
    level("w", "B-1", "TEE", 2),
    level("o", "B-1", "TEE", 1),
    // Une boutique qui a le même SKU à la même adresse n'est ni l'entrepôt ni l'en-ligne.
    level("s", "A-1", "TEE", 40),
    level("w", "A-1", "CAP", 8),
  );
  stock.reservations.stock("w", "TEE", 5);
  stock.reservations.stock("o", "TEE", 1);
  const handler = new ProposeAllocationHandler(
    stock.locations,
    bins,
    new AllocationsOnHand(stock.reservations),
    new InMemoryVirtualKits(),
  );
  return { ...stock, bins, handler };
}

const ask = (direction: "allocate" | "deallocate", ...lines: [string, number][]) =>
  new ProposeAllocationQuery(
    "o",
    direction,
    lines.map(([sku, quantity]) => ({ sku, quantity })),
  );

describe("ProposeAllocationHandler", () => {
  it("n'interroge que l'entrepôt et son en-ligne, pour les SKU demandés", async () => {
    const w = world();
    const [line] = await w.handler.execute(ask("allocate", ["TEE", 4]));
    expect(w.bins.asked).toEqual([{ locationIds: ["w", "o"], skus: ["TEE"] }]);
    expect(line?.bins.map(({ binCode, quantity }) => [binCode, quantity])).toEqual([
      ["B-1", 2],
      ["A-1", 2],
    ]);
  });

  it("dit le disponible d'où partent les pièces, réservé déduit", async () => {
    const w = world();
    w.reservations.seed(
      StockReservation.place(
        {
          id: "r",
          holder: { type: "cart", id: "c" },
          locationId: "o",
          itemRef: "TEE",
          quantity: 1,
          expiresAt: null,
        },
        new Date(0),
      ),
    );
    const [allocating] = await w.handler.execute(ask("allocate", ["TEE", 1]));
    const [deallocating] = await w.handler.execute(ask("deallocate", ["TEE", 1]));
    expect(allocating?.available).toBe(5);
    // L'unique pièce de l'en-ligne est promise à un panier : rien à reprendre.
    expect(deallocating?.available).toBe(0);
  });

  it("un SKU sans aucune pièce n'a ni adresse ni disponible, et ne fait pas échouer les autres", async () => {
    const w = world();
    const lines = await w.handler.execute(ask("allocate", ["MUG", 2], ["CAP", 3]));
    expect(lines.map(({ sku, available, bins }) => [sku, available, bins.length])).toEqual([
      ["MUG", 0, 0],
      ["CAP", 0, 1],
    ]);
  });

  it("propose moins que demandé quand l'entrepôt ne suffit pas, sans refuser", async () => {
    const w = world();
    const [line] = await w.handler.execute(ask("allocate", ["TEE", 50]));
    expect(line?.bins.reduce((sum, bin) => sum + bin.quantity, 0)).toBe(5);
    expect(line?.quantity).toBe(50);
  });

  it("refuse un emplacement qui n'est pas un en-ligne, ou inconnu", async () => {
    const w = world();
    await expect(
      w.handler.execute(new ProposeAllocationQuery("w", "allocate", [{ sku: "TEE", quantity: 1 }])),
    ).rejects.toBeInstanceOf(NotAnOnlineLocationError);
    await expect(
      w.handler.execute(new ProposeAllocationQuery("x", "allocate", [{ sku: "TEE", quantity: 1 }])),
    ).rejects.toBeInstanceOf(StockLocationNotFoundError);
  });
});
