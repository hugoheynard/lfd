import { InvalidItemRefError } from "../../../../ledger/domain/errors/ledger-errors.js";
import {
  ComponentCannotBeKitError,
  InvalidKitContentError,
  KitAlreadyHasRecipeError,
  KitHoldsStockError,
  KitInsideKitError,
  UnknownKitSkuError,
} from "../../errors/kit-errors.js";
import { BOX, declared, FREE } from "./kit-fixtures.js";

describe("La recette d'un kit", () => {
  it("se déclare en service, ses SKU normalisés", () => {
    const recipe = declared({ kitSku: " BOX ", components: [{ sku: " MUG ", quantity: 1 }] });
    expect(recipe.toPersistence()).toEqual({
      ...{ id: "r1", kitSku: "BOX", mode: "assembled", status: "active" },
      components: [{ sku: "MUG", quantity: 1 }],
      ...{ declaredAt: new Date(0), archivedAt: null },
    });
  });

  it.each([
    ["aucun composant", []],
    ["deux fois le même, même écrit autrement", [...BOX, { sku: "MUG ", quantity: 1 }]],
    ["lui-même", [{ sku: "BOX", quantity: 1 }]],
    ["zéro pièce", [{ sku: "MUG", quantity: 0 }]],
    ["une demi-pièce", [{ sku: "MUG", quantity: 0.5 }]],
    ["une quantité négative", [{ sku: "MUG", quantity: -1 }]],
    ["plus de mille pièces", [{ sku: "MUG", quantity: 1_001 }]],
    ["trop de composants", Array.from({ length: 51 }, (_, i) => ({ sku: `S${i}`, quantity: 1 }))],
  ])("refuse %s", (_, components) => {
    expect(() => declared({ components })).toThrow(InvalidKitContentError);
  });

  it("refuse un SKU à espace, et nomme ceux que le catalogue ignore", () => {
    expect(() => declared({ kitSku: "B X" })).toThrow(InvalidItemRefError);
    const unknown = () => declared({ standing: { ...FREE, known: new Set(["MUG"]) } });
    expect(unknown).toThrow(UnknownKitSkuError);
    expect(unknown).toThrow(/« BOX », « TEE »/u);
  });

  it("refuse une seconde recette en service, et un kit dans un kit, dans les deux sens", () => {
    expect(() => declared({ standing: { ...FREE, hasActiveRecipe: true } })).toThrow(
      KitAlreadyHasRecipeError,
    );
    const inside = () => declared({ standing: { ...FREE, kitsAmongComponents: ["MUG"] } });
    expect(inside).toThrow(KitInsideKitError);
    expect(inside).toThrow(/« MUG »/u);
    const parent = () => declared({ standing: { ...FREE, componentOf: ["BIG-BOX"] } });
    expect(parent).toThrow(ComponentCannotBeKitError);
    expect(parent).toThrow(/« BIG-BOX »/u);
  });

  it("virtuel : refusé tant que l'article tient au stock, en disant par quoi ; assemblé, il peut en avoir", () => {
    const standing = { ...FREE, holdings: ["3 pièces à « Lyon », dont 1 réservées", "un seuil"] };
    const virtual = () => declared({ mode: "virtual", standing });
    expect(virtual).toThrow(KitHoldsStockError);
    expect(virtual).toThrow(/3 pièces à « Lyon », dont 1 réservées ; un seuil/u);
    expect(declared({ standing }).mode).toBe("assembled");
    expect(declared({ mode: "virtual" }).mode).toBe("virtual");
  });

  it("s'archive une fois", () => {
    const recipe = declared();
    expect(recipe.archive(new Date(1))).toBe(true);
    expect(recipe.archive(new Date(2))).toBe(false);
    expect(recipe.toPersistence()).toMatchObject({ status: "archived", archivedAt: new Date(1) });
  });
});
