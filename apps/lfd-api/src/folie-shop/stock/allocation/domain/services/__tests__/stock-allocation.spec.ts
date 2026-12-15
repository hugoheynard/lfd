import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import { NotAnOnlineLocationError } from "../../errors/allocation-errors.js";
import { allocationPosting, allocationRoute, proposedBins } from "../stock-allocation.js";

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

describe("proposedBins — les cas limites", () => {
  it("l'ordre de lecture du stock ne change pas la proposition", () => {
    const forward = taken(proposedBins("o", "allocate", STOCK, 6));
    expect(taken(proposedBins("o", "allocate", [...STOCK].reverse(), 6))).toEqual(forward);
    const back = taken(proposedBins("o", "deallocate", STOCK, 5));
    expect(taken(proposedBins("o", "deallocate", [...STOCK].reverse(), 5))).toEqual(back);
  });

  it("sans pièce de l'en-ligne nulle part, alloue dans l'ordre des adresses seul", () => {
    const warehouseOnly = [at("w", "C-1", 1), at("w", "A-1", 1), at("w", "B-1", 1)];
    expect(taken(proposedBins("o", "allocate", warehouseOnly, 2))).toEqual([
      ["A-1", 1],
      ["B-1", 1],
    ]);
  });

  it("une désallocation rend d'abord ce qu'une allocation a pris en dernier", () => {
    const warehouse = [at("w", "A-1", 3), at("w", "B-1", 2), at("w", "C-1", 9)];
    const allocated = proposedBins("o", "allocate", warehouse, 5);
    const online = allocated.map(({ binCode, quantity }) => at("o", binCode, quantity));
    expect(taken(proposedBins("o", "deallocate", online, 4))).toEqual([
      ["B-1", 2],
      ["A-1", 2],
    ]);
  });

  it("demander zéro ne propose aucune adresse, demander tout les vide toutes", () => {
    expect(proposedBins("o", "allocate", STOCK, 0)).toEqual([]);
    expect(taken(proposedBins("o", "allocate", STOCK, 14))).toEqual([
      ["B-1", 2],
      ["A-1", 3],
      ["C-1", 9],
    ]);
  });

  it("ne réordonne pas le stock reçu", () => {
    const stock = Object.freeze([...STOCK]);
    expect(() => proposedBins("o", "deallocate", stock, 3)).not.toThrow();
    expect(stock).toEqual(STOCK);
  });
});

describe("allocationPosting", () => {
  const lines = [{ binId: "b", sku: "TEE", quantity: 3 }];

  it("ne bouge pas l'étagère : les deux bouts portent la même adresse, quel que soit le sens", () => {
    for (const route of [
      { from: "w", to: "o" },
      { from: "o", to: "w" },
    ]) {
      expect(allocationPosting(route, lines)).toEqual([
        {
          kind: "move",
          reason: "allocate",
          itemRef: "TEE",
          quantity: 3,
          from: { locationId: route.from, binId: "b" },
          to: { locationId: route.to, binId: "b" },
        },
      ]);
    }
  });
});
