import {
  StockBinNotFoundError,
  StockLocationNotActiveError,
  StockLocationNotFoundError,
} from "../../../../location/domain/errors/location-errors.js";
import { InvalidStockMoveError } from "../../errors/ledger-errors.js";
import type { MoveLine, StockPlace } from "../../stock-posting-line.js";
import { assertPlacements, placesOf } from "../stock-placement.js";
import { postingWorld } from "./stock-posting-fixtures.js";

function move(reason: MoveLine["reason"], from: StockPlace, to: StockPlace): MoveLine {
  return { kind: "move", reason, itemRef: "SKU", quantity: 1, from, to };
}

const W_GEN = { locationId: "w", binId: "w-gen" };
const W_A1 = { locationId: "w", binId: "w-a1" };
const O_GEN = { locationId: "o", binId: "w-gen" };
const S_GEN = { locationId: "s", binId: "s-gen" };
const TRANSIT = { locationId: "t", binId: "t-bin" };

describe("assertPlacements", () => {
  it("admet ce que chaque raison relie", () => {
    const { locations } = postingWorld();
    expect(() =>
      assertPlacements(
        [
          move("bin_move", W_GEN, W_A1),
          move("allocate", W_GEN, O_GEN),
          move("allocate", O_GEN, W_GEN),
          move("transfer_out", W_GEN, TRANSIT),
          move("transfer_in", TRANSIT, S_GEN),
        ],
        locations,
      ),
    ).not.toThrow();
  });

  it.each([
    ["bin_move", W_GEN, S_GEN],
    ["bin_move", W_GEN, W_GEN],
    ["allocate", W_GEN, { locationId: "o", binId: "w-a1" }],
    ["allocate", W_GEN, S_GEN],
    ["transfer_out", W_GEN, S_GEN],
    ["transfer_in", S_GEN, W_GEN],
  ] as const)("refuse un %s qui ne relie pas ce que sa raison relie", (reason, from, to) => {
    const { locations } = postingWorld();
    expect(() => assertPlacements([move(reason, from, to)], locations)).toThrow(
      InvalidStockMoveError,
    );
  });

  it("refuse une adresse qui n'est pas celle de l'emplacement", () => {
    const { locations } = postingWorld();
    const line = {
      kind: "exit",
      reason: "write_off",
      itemRef: "SKU",
      quantity: 1,
      place: { locationId: "s", binId: "w-gen" },
    } as const;
    expect(() => assertPlacements([line], locations)).toThrow(StockBinNotFoundError);
  });

  it("refuse un emplacement qu'elle ne connaît pas", () => {
    const { locations } = postingWorld();
    const line = {
      kind: "exit",
      reason: "write_off",
      itemRef: "SKU",
      quantity: 1,
      place: { locationId: "ghost", binId: "x" },
    } as const;
    expect(() => assertPlacements([line], locations)).toThrow(StockLocationNotFoundError);
  });
});

describe("assertPlacements — frontières", () => {
  const exit = (place: StockPlace) =>
    ({ kind: "exit", reason: "write_off", itemRef: "SKU", quantity: 1, place }) as const;

  it("refuse un emplacement archivé, en lecture comme en écriture", () => {
    const { shop, locations } = postingWorld();
    shop.archive({ holdsStock: false, activeHosted: [], incomingTransfers: [] });
    expect(() => assertPlacements([exit(S_GEN)], locations)).toThrow(StockLocationNotActiveError);
  });

  it("refuse une adresse archivée, alors que l'emplacement reste actif", () => {
    const { warehouse, locations } = postingWorld();
    warehouse.archiveBin("w-a1", false);
    expect(() => assertPlacements([exit(W_A1)], locations)).toThrow(StockBinNotFoundError);
    expect(() => assertPlacements([exit(W_GEN)], locations)).not.toThrow();
  });

  it("refuse, pour l'en-ligne, une adresse de son hôte archivée", () => {
    const { warehouse, locations } = postingWorld();
    warehouse.archiveBin("w-a1", false);
    expect(() => assertPlacements([exit({ locationId: "o", binId: "w-a1" })], locations)).toThrow(
      StockBinNotFoundError,
    );
  });

  it("l'en-ligne ne tient pas d'adresse qui n'est pas celle de son entrepôt hôte", () => {
    const { locations } = postingWorld();
    expect(() => assertPlacements([exit({ locationId: "o", binId: "s-gen" })], locations)).toThrow(
      StockBinNotFoundError,
    );
  });

  it("un déplacement vers un emplacement archivé est refusé avant même de lire sa raison", () => {
    const { shop, locations } = postingWorld();
    shop.archive({ holdsStock: false, activeHosted: [], incomingTransfers: [] });
    expect(() => assertPlacements([move("transfer_in", TRANSIT, S_GEN)], locations)).toThrow(
      StockLocationNotActiveError,
    );
  });

  it("un déplacement dont le départ est inconnu est refusé en le disant", () => {
    const { locations } = postingWorld();
    expect(() =>
      assertPlacements([move("bin_move", { locationId: "ghost", binId: "x" }, W_GEN)], locations),
    ).toThrow(StockLocationNotFoundError);
  });

  it.each([
    ["transfer_out", TRANSIT, TRANSIT],
    ["transfer_out", TRANSIT, W_GEN],
    ["transfer_in", W_GEN, W_GEN],
    ["transfer_in", S_GEN, TRANSIT],
  ] as const)("refuse un %s dont le transit est du mauvais côté", (reason, from, to) => {
    const { locations } = postingWorld();
    expect(() => assertPlacements([move(reason, from, to)], locations)).toThrow(
      InvalidStockMoveError,
    );
  });

  it("un transfert relie deux emplacements physiques différents via le transit, jamais directement", () => {
    const { locations } = postingWorld();
    expect(() => assertPlacements([move("transfer_out", W_GEN, S_GEN)], locations)).toThrow(
      InvalidStockMoveError,
    );
  });

  it("allocate sur une autre adresse que celle de départ est refusé : la pièce ne bouge pas de l'étagère", () => {
    const { locations } = postingWorld();
    expect(() =>
      assertPlacements([move("allocate", W_GEN, { locationId: "o", binId: "w-a1" })], locations),
    ).toThrow(InvalidStockMoveError);
  });

  it("le refus nomme la raison du mouvement", () => {
    const { locations } = postingWorld();
    expect(() => assertPlacements([move("bin_move", W_GEN, S_GEN)], locations)).toThrow(
      /« bin_move »/u,
    );
  });

  it("refuse l'écriture entière dès qu'une ligne est fautive, même la dernière", () => {
    const { locations } = postingWorld();
    expect(() =>
      assertPlacements([move("bin_move", W_GEN, W_A1), move("bin_move", W_GEN, S_GEN)], locations),
    ).toThrow(InvalidStockMoveError);
  });
});

describe("placesOf", () => {
  it("un déplacement touche deux lieux, départ puis arrivée ; les autres formes un seul", () => {
    expect(placesOf(move("bin_move", W_GEN, W_A1))).toEqual([W_GEN, W_A1]);
    expect(
      placesOf({ kind: "exit", reason: "sale", itemRef: "SKU", quantity: 1, place: S_GEN }),
    ).toEqual([S_GEN]);
  });
});

describe("assertPlacements — une revalorisation", () => {
  const at = (binId: string) =>
    ({
      kind: "revaluation",
      reason: "revaluation",
      itemRef: "SKU",
      quantity: 1,
      amountMillicents: 1n,
      place: { locationId: "w", binId },
    }) as const;

  it("accepte l'entrepôt archivé depuis sa réception, pas l'adresse d'un autre", () => {
    const { warehouse, locations } = postingWorld();
    warehouse.archive({ holdsStock: false, activeHosted: [], incomingTransfers: [] });
    expect(() => assertPlacements([at("w-gen")], locations)).not.toThrow();
    expect(() => assertPlacements([at("s-gen")], locations)).toThrow(StockBinNotFoundError);
  });
});
