import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import { NotAnOnlineLocationError } from "../../errors/allocation-errors.js";
import { allocationRoute, proposedBins } from "../stock-allocation.js";

const at = (locationId: string, binCode: string, quantity: number) => ({
  sku: "TEE",
  locationId,
  binId: binCode,
  binCode,
  quantity,
});
const taken = (bins: ReturnType<typeof proposedBins>) =>
  bins.map(({ binCode, quantity }) => [binCode, quantity]);

const STOCK = [
  at("w", "A-1", 3),
  at("w", "B-1", 2),
  at("w", "C-1", 9),
  at("o", "B-1", 1),
  at("o", "D-1", 4),
];

describe("proposedBins", () => {
  it("alloue d'abord là où l'en-ligne a déjà le SKU, puis dans l'ordre des adresses", () => {
    expect(taken(proposedBins("o", "allocate", STOCK, 6))).toEqual([
      ["B-1", 2],
      ["A-1", 3],
      ["C-1", 1],
    ]);
  });

  it("désalloue dans l'ordre inverse, sur les seules pièces de l'en-ligne", () => {
    expect(taken(proposedBins("o", "deallocate", STOCK, 5))).toEqual([
      ["D-1", 4],
      ["B-1", 1],
    ]);
  });

  it("propose moins que demandé quand le stock ne suffit pas", () => {
    expect(taken(proposedBins("o", "deallocate", STOCK, 50))).toEqual([
      ["D-1", 4],
      ["B-1", 1],
    ]);
  });
});

describe("allocationRoute", () => {
  it("relie l'entrepôt et son en-ligne dans le sens du geste, et refuse le reste", () => {
    const host = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "b" });
    const online = StockLocation.openOnline({ id: "o", name: "En ligne", host });
    expect(allocationRoute(online, "allocate")).toEqual({ from: "w", to: "o" });
    expect(allocationRoute(online, "deallocate")).toEqual({ from: "o", to: "w" });
    expect(() => allocationRoute(host, "allocate")).toThrow(NotAnOnlineLocationError);
  });
});
