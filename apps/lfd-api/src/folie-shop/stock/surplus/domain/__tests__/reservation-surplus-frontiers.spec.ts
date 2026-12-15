import { StockReservation } from "../../../reservation/domain/entities/stock-reservation.js";
import { deltasOf, holdersToRelease } from "../reservation-surplus.js";

let rank = 0;
/** Une promesse de `holder`, posée à la minute `minute`, d'identifiant croissant. */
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

/** Qui perd sa promesse quand `itemRef` perd `lost` pièces sur `onHand`. */
const losing = (
  lost: number,
  onHand: number,
  reservations: readonly StockReservation[],
  itemRef = "TEE",
) =>
  holdersToRelease(
    [{ ...key(itemRef), delta: -lost }],
    [
      {
        ...key(itemRef),
        onHand,
        reserved: reservations.reduce((sum, one) => sum + one.quantity, 0),
      },
    ],
    reservations,
  ).map((holder) => holder.id);

describe("holdersToRelease — les bords", () => {
  it("un détenteur à deux promesses sur un article ne part qu'une fois, avec les deux", () => {
    const reservations = [
      held("double", "TEE", 2, 1),
      held("simple", "TEE", 2, 2),
      held("double", "TEE", 1, 3),
    ];
    // Reste 4 pour 5 promis : il manque une pièce. La plus récente est celle de « double » ;
    // en le relâchant en entier (2 + 1), le surplus est couvert et « simple » garde la sienne.
    expect(losing(6, 10, reservations)).toEqual(["double"]);
  });

  it("à égalité d'instant, la dernière posée part d'abord, détenteur à deux promesses compris", () => {
    const reservations = [
      held("double", "TEE", 1, 5),
      held("simple", "TEE", 1, 5),
      held("double", "TEE", 1, 5),
    ];
    // Même minute : l'identifiant le plus grand est celui de la seconde promesse de « double ».
    expect(losing(1, 3, reservations)).toEqual(["double"]);
  });

  it("juste assez de pièces pour tout tenir : personne ne perd rien", () => {
    const reservations = [held("a", "TEE", 3, 1), held("b", "TEE", 2, 2)];
    expect(losing(5, 10, reservations)).toEqual([]);
  });

  it("un pièce de moins que le promis relâche exactement une promesse, jamais deux", () => {
    const reservations = [held("a", "TEE", 3, 1), held("b", "TEE", 2, 2)];
    expect(losing(6, 10, reservations)).toEqual(["b"]);
  });

  it("une ligne de solde que personne ne tient ne relâche personne", () => {
    expect(losing(4, 4, [])).toEqual([]);
  });

  it("un constat qui ajoute des pièces ne relâche personne", () => {
    const reservations = [held("a", "TEE", 3, 1)];
    expect(
      holdersToRelease(
        [{ ...key("TEE"), delta: 2 }],
        [{ ...key("TEE"), onHand: 5, reserved: 3 }],
        reservations,
      ),
    ).toEqual([]);
  });

  it("les promesses d'un autre emplacement du même article ne comptent pas", () => {
    const elsewhere = StockReservation.place(
      {
        id: "z",
        holder: { type: "cart", id: "ailleurs" },
        ...{ locationId: "o", itemRef: "TEE", quantity: 9, expiresAt: null },
      },
      new Date(0),
    );
    expect(losing(10, 10, [held("a", "TEE", 1, 1), elsewhere])).toEqual(["a"]);
  });
});

describe("deltasOf — ce qui ne change pas le physique", () => {
  const at = (locationId: string, binId: string) => ({ locationId, binId });

  it("un déplacement entre adresses ou entre emplacements n'est pas un constat", () => {
    expect(
      deltasOf([
        {
          ...{ kind: "move", reason: "bin_move", itemRef: "TEE", quantity: 3 },
          from: at("w", "a"),
          to: at("w", "b"),
        },
      ]),
    ).toEqual([]);
  });

  it("deux lots d'un même article sont deux lignes de solde", () => {
    const exit = { kind: "exit", reason: "count_adjust", itemRef: "TEE", quantity: 1 } as const;
    const deltas = deltasOf([
      { ...exit, place: at("w", "a"), lotRef: "L2" },
      { ...exit, place: at("w", "a") },
    ]);
    expect(deltas.map(({ lotRef, delta }) => [lotRef, delta]).sort()).toEqual([
      ["L2", -1],
      ["NONE", -1],
    ]);
  });

  it("une entrée qui compense exactement une sortie laisse un delta nul", () => {
    const line = { reason: "count_adjust", itemRef: "TEE", quantity: 2 } as const;
    expect(
      deltasOf([
        { ...line, kind: "exit", place: at("w", "a") },
        { ...line, kind: "entryAtAverage", unit: "piece", place: at("w", "b") },
      ]),
    ).toEqual([{ ...key("TEE"), delta: 0 }]);
  });
});
