import { StockReservation } from "../../../reservation/domain/entities/stock-reservation.js";
import { deltasOf, holdersToRelease } from "../reservation-surplus.js";

let rank = 0;
const held = (holder: string, itemRef: string, quantity: number, minute: number) =>
  StockReservation.place(
    {
      id: `r${String((rank += 1)).padStart(3, "0")}`,
      holder: { type: "cart", id: holder },
      ...{ locationId: "w", itemRef, quantity, expiresAt: null },
    },
    new Date(minute * 60_000),
  );
const key = (itemRef: string) => ({ locationId: "w", itemRef, lotRef: "NONE" });
const released = (
  delta: Readonly<Record<string, number>>,
  onHand: number,
  reservations: readonly StockReservation[],
) =>
  holdersToRelease(
    Object.entries(delta).map(([sku, pieces]) => ({ ...key(sku), delta: pieces })),
    Object.keys(delta).map((sku) => ({
      ...key(sku),
      onHand,
      reserved: reservations
        .filter((one) => one.itemRef === sku)
        .reduce((sum, one) => sum + one.quantity, 0),
    })),
    reservations,
  ).map((holder) => holder.id);

describe("holdersToRelease — qui perd sa promesse", () => {
  it("personne, tant qu'il reste de quoi tenir chacune", () => {
    expect(released({ TEE: -5 }, 10, [held("a", "TEE", 5, 1)])).toEqual([]);
  });

  it("les plus récents d'abord, jusqu'à couvrir, chacun en entier", () => {
    const reservations = [
      held("ancien", "TEE", 3, 1),
      held("milieu", "TEE", 4, 2),
      held("récent", "TEE", 2, 3),
    ];
    expect(released({ TEE: -2 }, 10, reservations)).toEqual(["récent"]);
    expect(released({ TEE: -4 }, 10, reservations)).toEqual(["récent", "milieu"]);
    expect(released({ TEE: -10 }, 10, reservations)).toEqual(["récent", "milieu", "ancien"]);
  });

  it("à la même minute, la dernière posée part d'abord", () => {
    const reservations = [held("a", "TEE", 1, 1), held("b", "TEE", 1, 1)];
    expect(released({ TEE: -1 }, 2, reservations)).toEqual(["b"]);
  });

  it("un détenteur relâché pour un article allège le suivant", () => {
    const reservations = [
      held("double", "CAP", 2, 5),
      held("simple", "TEE", 2, 6),
      held("double", "TEE", 2, 1),
    ];
    expect(released({ CAP: -2, TEE: -2 }, 4, reservations)).toEqual(["simple"]);
    expect(released({ CAP: -3, TEE: -2 }, 4, reservations)).toEqual(["double"]);
  });
});

describe("deltasOf — ce qu'un constat change à chaque solde", () => {
  it("additionne les adresses, et une entrée compense une sortie", () => {
    const at = (binId: string) => ({ locationId: "w", binId });
    const line = { reason: "count_adjust", itemRef: "TEE" } as const;
    expect(
      deltasOf([
        { ...line, kind: "exit", quantity: 3, place: at("a") },
        { ...line, kind: "entryAtAverage", unit: "piece", quantity: 1, place: at("b") },
        { ...line, itemRef: "CAP", kind: "exit", quantity: 1, place: at("a") },
      ]),
    ).toEqual([
      { ...key("CAP"), delta: -1 },
      { ...key("TEE"), delta: -2 },
    ]);
  });
});
