import { StockShortageError } from "../../../ledger/domain/errors/ledger-errors.js";
import type { KitComponent, KitMode } from "../../domain/entities/kit-recipe.js";
import {
  ComponentCannotBeKitError,
  KitAlreadyHasRecipeError,
  KitHoldsStockError,
  KitInsideKitError,
  KitRecipeNotFoundError,
  UnknownKitSkuError,
} from "../../domain/errors/kit-errors.js";
import { kitWorld } from "./kit-doubles.js";

type World = ReturnType<typeof kitWorld>;

const BOX: readonly KitComponent[] = [
  { sku: "MUG", quantity: 1 },
  { sku: "TEE", quantity: 2 },
];

const declare = (
  w: World,
  kitSku = "BOX",
  mode: KitMode = "assembled",
  components = BOX,
  intentKey = `declare-${kitSku}-${mode}`,
) => w.declare.execute({ payload: { kitSku, mode, components }, staffUserId: "ana", intentKey });

const order = (recipeId: string, quantity = 1, intentKey = "k", binId = "w-gen") => ({
  payload: { recipeId, locationId: "w", binId, quantity },
  staffUserId: "ana",
  intentKey,
});

describe("Déclarer la recette d'un kit", () => {
  it("l'écrit une fois par intention, et l'inscrit au journal", async () => {
    const w = kitWorld();
    const id = await declare(w);
    expect(await declare(w)).toBe(id);
    expect(w.recipes.rows.size).toBe(1);
    expect(w.journal.facts).toMatchObject([
      {
        type: "folie_shop_kit_recipe.declared",
        payload: { subjectLabel: "BOX", mode: "assembled", components: BOX },
      },
    ]);
  });

  it("refuse une seconde recette, un SKU inconnu, un kit dans un kit, dans les deux sens", async () => {
    const w = kitWorld();
    const id = await declare(w);
    await expect(declare(w, "BOX", "assembled", BOX, "autre")).rejects.toThrow(
      KitAlreadyHasRecipeError,
    );
    await expect(declare(w, "GHOST")).rejects.toThrow(UnknownKitSkuError);
    await expect(declare(w, "BIG", "assembled", [{ sku: "BOX", quantity: 1 }])).rejects.toThrow(
      KitInsideKitError,
    );
    await expect(declare(w, "MUG", "assembled", [{ sku: "CAP", quantity: 1 }])).rejects.toThrow(
      ComponentCannotBeKitError,
    );
    await w.archive.execute({ recipeId: id });
    await expect(
      declare(w, "BIG", "assembled", [{ sku: "BOX", quantity: 1 }], "apres"),
    ).resolves.toBeDefined();
  });

  it("virtuel : verrouille la valeur de l'article avant de lire ce qu'il a au stock", async () => {
    const w = kitWorld();
    await declare(w, "BOX", "virtual");
    expect(w.log.calls).toEqual(["lock:kit_recipes", "values.lockMany", "holdings.of"]);
    expect(w.values.lockOrders).toEqual([["BOX"]]);
  });

  it("virtuel : nomme tout ce qui le retient au stock", async () => {
    const w = kitWorld();
    w.holdings.current = {
      pieces: [{ locationName: "Lyon", onHand: 3, reserved: 1 }],
      replenishedAt: ["Bellecour"],
      discrepanciesAt: ["Vaise"],
    };
    w.incoming.rows.push({
      ...{ sku: "BOX", locationId: "w", pieces: 12, expectedOn: "2000-01-01" },
      source: { kind: "order", id: "po", reference: "PO-2000-0007" },
    });
    const refused = await declare(w, "BOX", "virtual").catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(KitHoldsStockError);
    for (const named of ["3 pièces à « Lyon », dont 1", "PO-2000-0007", "Bellecour", "Vaise"]) {
      expect(String(refused)).toContain(named);
    }
    expect(w.recipes.rows.size).toBe(0);
    await expect(declare(w, "BOX", "assembled")).resolves.toBeDefined();
  });

  it("s'archive une fois ; 404 sur une recette inconnue", async () => {
    const w = kitWorld();
    const recipeId = await declare(w);
    await w.archive.execute({ recipeId });
    await w.archive.execute({ recipeId });
    expect(w.journal.types()).toEqual([
      "folie_shop_kit_recipe.declared",
      "folie_shop_kit_recipe.archived",
    ]);
    await expect(w.archive.execute({ recipeId: "?" })).rejects.toThrow(KitRecipeNotFoundError);
  });
});

describe("Assembler et désassembler", () => {
  it("verrouille toutes les valeurs d'abord, kit compris, puis écrit un document numéroté", async () => {
    const w = kitWorld();
    const recipeId = await declare(w);
    w.put("MUG", 5, 501n);
    w.put("TEE", 9, 1_000n);
    const id = await w.assemble.execute(order(recipeId, 2));
    expect(await w.assemble.execute(order(recipeId, 2))).toBe(id);
    expect(w.values.lockOrders[0]).toEqual(["BOX", "MUG", "TEE"]);
    expect(w.orders.rows).toMatchObject([
      { id, reference: "KIT-1970-0001", operation: "assemble", quantity: 2, performedBy: "ana" },
    ]);
    expect(w.postings.posted).toHaveLength(1);
    expect(w.postings.posted[0]).toMatchObject({
      source: { type: "kit_order", id },
      lines: [
        { kind: "exit", itemRef: "MUG", quantity: 2 },
        { kind: "exit", itemRef: "TEE", quantity: 4 },
        // 2 × 501 ÷ 5 = 200,4 ; 4 × 1000 ÷ 9 = 444,4.
        { kind: "entry", itemRef: "BOX", quantity: 2, valueMillicents: 644n },
      ],
    });
    expect(w.journal.facts.at(-1)).toMatchObject({
      type: "folie_shop_stock.kit_assembled",
      payload: { subjectLabel: "KIT-1970-0001", kitSku: "BOX", kits: 2 },
    });
    expect(JSON.stringify(w.journal.facts.at(-1)?.payload)).not.toContain("644");
  });

  it("ne consomme ni une pièce promise, ni une pièce dans un carton, et ne tire pas de numéro", async () => {
    const w = kitWorld();
    const recipeId = await declare(w);
    w.put("MUG", 5, 500n);
    w.put("TEE", 4, 400n);
    w.promise({ type: "cart", id: "p" }, "w", "TEE", 3);
    await expect(w.assemble.execute(order(recipeId))).rejects.toThrow(/que 1 « TEE »/u);
    w.put("TEE", 4, 400n, "w-gen", 3);
    await expect(w.assemble.execute(order(recipeId, 1, "k2"))).rejects.toThrow(StockShortageError);
    expect(w.postings.posted).toEqual([]);
    expect(w.orders.rows).toEqual([]);
    expect(await w.numbering.next()).toBe(1);
  });

  it("désassemble avec une recette archivée : sans elle, les kits faits n'auraient plus de sortie", async () => {
    const w = kitWorld();
    const recipeId = await declare(w);
    await w.archive.execute({ recipeId });
    w.put("BOX", 1, 101n);
    await w.disassemble.execute(order(recipeId));
    expect(w.postings.posted[0]?.lines).toMatchObject([
      { kind: "exit", itemRef: "BOX" },
      { kind: "entry", itemRef: "MUG", valueMillicents: 34n },
      { kind: "entry", itemRef: "TEE", valueMillicents: 67n },
    ]);
    expect(w.journal.types().at(-1)).toBe("folie_shop_stock.kit_disassembled");
  });

  it("404 sur une recette inconnue, avant de rien verrouiller", async () => {
    const w = kitWorld();
    await expect(w.assemble.execute(order("?"))).rejects.toThrow(KitRecipeNotFoundError);
    expect(w.values.lockOrders).toEqual([]);
  });
});
