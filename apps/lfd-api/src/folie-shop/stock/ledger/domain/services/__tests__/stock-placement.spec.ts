import {
  StockBinNotFoundError,
  StockLocationNotFoundError,
} from "../../../../location/domain/errors/location-errors.js";
import { InvalidStockMoveError } from "../../errors/ledger-errors.js";
import type { MoveLine, StockPlace } from "../../stock-posting-line.js";
import { assertPlacements } from "../stock-placement.js";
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
