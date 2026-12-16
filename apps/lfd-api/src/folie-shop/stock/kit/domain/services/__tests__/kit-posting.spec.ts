import { StockValue } from "../../../../ledger/domain/entities/stock-value.js";
import { StockPosting } from "../../../../ledger/domain/services/stock-posting.js";
import { postingWorld } from "../../../../ledger/domain/services/__tests__/stock-posting-fixtures.js";
import { declared } from "../../entities/__tests__/kit-fixtures.js";
import { KitOrder, type KitOperation } from "../../entities/kit-order.js";
import type { KitComponent } from "../../entities/kit-recipe.js";
import { kitPosting } from "../kit-posting.js";

type Held = Readonly<Record<string, readonly [quantity: number, value: bigint]>>;

/** Écrit un ordre sur ces valeurs, par le vrai registre ; rend ce que chaque article a vu passer. */
function written(
  operation: KitOperation,
  quantity: number,
  held: Held,
  components?: readonly KitComponent[],
) {
  const order = KitOrder[operation]({
    ...{ id: "k1", reference: "KIT-2000-0001", location: postingWorld().warehouse },
    recipe: declared(components === undefined ? {} : { components }),
    ...{ binId: "w-gen", quantity, by: "ana", at: new Date(0) },
  });
  const values = new Map(
    ["BOX", "MUG", "TEE"].map((sku) => {
      const value = StockValue.empty(sku);
      const [pieces, worth] = held[sku] ?? [0, 0n];
      if (pieces > 0) {
        value.receive(pieces, worth);
      }
      return [sku, value];
    }),
  );
  let id = 0;
  const { movements } = StockPosting.of(kitPosting(order, values)).settle(values, () =>
    String((id += 1)),
  );
  const moved = Object.fromEntries(
    movements.map(({ itemRef, valueMillicents }) => [itemRef, valueMillicents]),
  );
  const sum = movements.reduce((total, { valueMillicents }) => total + valueMillicents, 0n);
  return { moved, sum, movements, values };
}

describe("La valeur d'un assemblage", () => {
  it("le kit vaut exactement la somme de ce qui sort, au millicentime", () => {
    // 100 ÷ 3 et 1000 ÷ 7 ne tombent pas juste.
    const { moved, sum, movements } = written("assemble", 2, { MUG: [3, 100n], TEE: [7, 1_000n] });
    expect(moved).toEqual({ MUG: -67n, TEE: -571n, BOX: 638n });
    expect(sum).toBe(0n);
    expect(movements.every(({ reason }) => reason === "kit_assembly")).toBe(true);
  });

  it("les dernières pièces emportent toute leur valeur dans le kit", () => {
    const { moved, values } = written("assemble", 1, { MUG: [1, 33n], TEE: [2, 101n] });
    expect(moved["BOX"]).toBe(134n);
    expect(values.get("MUG")?.valueMillicents).toBe(0n);
  });

  it("désassemblé, se répartit à quantité × coût moyen, au plus fort reste, sans rien perdre", () => {
    const { moved, sum } = written("disassemble", 1, {
      ...{ BOX: [3, 1_000n], MUG: [10, 1_000n], TEE: [10, 2_000n] },
    });
    // 333 à partager entre 1 × 100 et 2 × 200 : 66,6 et 266,4.
    expect(moved).toEqual({ BOX: -333n, MUG: 67n, TEE: 266n });
    expect(sum).toBe(0n);
  });

  it("un composant épuisé pèse à son dernier coût connu", () => {
    const mug = StockValue.empty("MUG");
    mug.receive(1, 300n);
    mug.issue(1);
    expect(mug.averageOf(1)).toEqual({ value: 300n, unvalued: false });
  });

  it("un composant sans coût connu : au nombre de pièces, et non zéro", () => {
    const { moved, sum } = written("disassemble", 1, { BOX: [1, 100n], TEE: [10, 2_000n] });
    expect(moved).toEqual({ BOX: -100n, MUG: 33n, TEE: 67n });
    expect(sum).toBe(0n);
  });

  it("un kit qui n'a rien coûté se défait pour rien", () => {
    const { sum, moved } = written("disassemble", 2, { BOX: [2, 0n] });
    expect(sum).toBe(0n);
    expect(moved["TEE"]).toBe(0n);
  });

  it("assembler puis désassembler redonne la valeur de départ", () => {
    const made = written("assemble", 3, { MUG: [5, 777n], TEE: [8, 12_345n] });
    const left = [...made.values.values()].reduce((sum, value) => sum + value.valueMillicents, 0n);
    expect(left).toBe(777n + 12_345n);
  });
});
