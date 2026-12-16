import type { TransferLine, TransferPick } from "../../entities/transfer-state.js";
import { arrivalLines, departureLines } from "../transfer-posting.js";

const TRANSIT = { locationId: "t", binId: "t-1" };
const SHELF = { locationId: "s", binId: "s-gen" };

const line = (sku: string, quantity: number, received: number | null, lost: number | null) =>
  ({
    sku,
    quantity,
    received,
    lost,
    lossReason: lost === null || lost === 0 ? null : "lost_in_transit",
  }) satisfies TransferLine;

/** Ce qui entre moins ce qui sort de chaque SKU au transit, signé comme le registre. */
function transitBalance(lines: ReturnType<typeof arrivalLines>): Map<string, number> {
  const balance = new Map<string, number>();
  for (const posting of lines) {
    balance.set(posting.itemRef, (balance.get(posting.itemRef) ?? 0) - posting.quantity);
  }
  return balance;
}

describe("departureLines", () => {
  it("part de chaque adresse prélevée vers le transit, une ligne par adresse", () => {
    const picks: readonly TransferPick[] = [
      { binId: "a", sku: "TEE", quantity: 3 },
      { binId: "b", sku: "TEE", quantity: 2 },
    ];
    expect(departureLines("w", picks, TRANSIT)).toEqual([
      {
        kind: "move",
        reason: "transfer_out",
        itemRef: "TEE",
        quantity: 3,
        from: { locationId: "w", binId: "a" },
        to: TRANSIT,
      },
      {
        kind: "move",
        reason: "transfer_out",
        itemRef: "TEE",
        quantity: 2,
        from: { locationId: "w", binId: "b" },
        to: TRANSIT,
      },
    ]);
  });

  // Une écriture au registre refuse une quantité nulle : une ligne à zéro
  // ferait échouer tout le départ.
  it("n'écrit aucune ligne pour une adresse à zéro", () => {
    expect(departureLines("w", [{ binId: "a", sku: "TEE", quantity: 0 }], TRANSIT)).toEqual([]);
  });
});

describe("arrivalLines", () => {
  it("un compté partiel entre ce qui est arrivé, et sort le manquant du transit", () => {
    expect(arrivalLines([line("TEE", 5, 3, 2)], TRANSIT, SHELF)).toEqual([
      {
        kind: "move",
        reason: "transfer_in",
        itemRef: "TEE",
        quantity: 3,
        from: TRANSIT,
        to: SHELF,
      },
      { kind: "exit", reason: "write_off", itemRef: "TEE", quantity: 2, place: TRANSIT },
    ]);
  });

  it("tout arrivé n'écrit aucune perte, tout perdu n'écrit aucune entrée", () => {
    expect(
      arrivalLines([line("TEE", 5, 5, 0)], TRANSIT, SHELF).map((posting) => posting.reason),
    ).toEqual(["transfer_in"]);
    expect(
      arrivalLines([line("TEE", 5, 0, 5)], TRANSIT, SHELF).map((posting) => posting.reason),
    ).toEqual(["write_off"]);
  });

  it("un transfert pas encore réceptionné n'écrit rien", () => {
    expect(arrivalLines([line("TEE", 5, null, null)], TRANSIT, SHELF)).toEqual([]);
  });

  // Le transit de ce transfert se vide exactement : parti = reçu + perdu.
  it("vide le transit de ce que le départ y a mis, SKU par SKU", () => {
    const received = [line("TEE", 5, 4, 1), line("CAP", 2, 0, 2), line("MUG", 3, 3, 0)];
    const picks: readonly TransferPick[] = [
      { binId: "a", sku: "TEE", quantity: 3 },
      { binId: "b", sku: "TEE", quantity: 2 },
      { binId: "a", sku: "CAP", quantity: 2 },
      { binId: "a", sku: "MUG", quantity: 3 },
    ];
    const balance = transitBalance(arrivalLines(received, TRANSIT, SHELF));
    for (const { sku, quantity } of received) {
      const departed = departureLines("w", picks, TRANSIT)
        .filter((posting) => posting.itemRef === sku)
        .reduce((sum, posting) => sum + posting.quantity, 0);
      expect(departed).toBe(quantity);
      expect(departed + (balance.get(sku) ?? 0)).toBe(0);
    }
  });
});
