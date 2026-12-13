import { colourIds, sizeIds } from "../../domain/entities/__tests__/product-fixtures.js";
import {
  ProductCategoryNotActiveError,
  ProductCategoryNotFoundError,
  ProductNotFoundError,
} from "../../domain/errors/product-errors.js";
import { VariantOfAnotherProductError } from "../../domain/errors/variant-errors.js";
import { ArchiveProductCommand, ArchiveProductHandler } from "../../lifecycle/archive-product.js";
import {
  DeclareProductAxesCommand,
  DeclareProductAxesHandler,
} from "../../lifecycle/declare-product-axes.js";
import { DeleteProductCommand, DeleteProductHandler } from "../../lifecycle/delete-product.js";
import {
  DraftProductCommand,
  DraftProductHandler,
  type DraftProductPayload,
} from "../../lifecycle/draft-product.js";
import { MoveProductCommand, MoveProductHandler } from "../../lifecycle/move-product.js";
import { RestoreProductCommand, RestoreProductHandler } from "../../lifecycle/restore-product.js";
import {
  ChangeVariantPricesCommand,
  ChangeVariantPricesHandler,
} from "../../variants/change-variant-prices.js";
import {
  GenerateVariantsCommand,
  GenerateVariantsHandler,
} from "../../variants/generate-variants.js";
import {
  SetDefaultVariantCommand,
  SetDefaultVariantHandler,
} from "../../variants/set-default-variant.js";
import { productWorld, type ProductWorld } from "./product-doubles.js";

const STAFF = "staff-1";

async function draft(
  world: ProductWorld,
  categoryId = "cat-tees",
  key = "k",
  axes?: DraftProductPayload["axes"],
): Promise<string> {
  return new DraftProductHandler(
    world.products,
    world.categories,
    world.codes,
    world.sources,
    world.lock,
    world.journal,
    world.uow,
    world.ids,
    world.clock,
    world.intents,
    world.slugs,
  ).execute(
    new DraftProductCommand({ name: { fr: "T-shirt Folie" }, categoryId, axes }, STAFF, key),
  );
}

async function declareTeeAxes(world: ProductWorld, id: string): Promise<void> {
  await new DeclareProductAxesHandler(
    world.products,
    world.sources,
    world.journal,
    world.uow,
    world.ids,
    world.publication,
  ).execute(
    new DeclareProductAxesCommand(id, {
      sizeChartId: "chart-adult",
      colourIds: colourIds("Noir", "Blanc"),
      formats: [{ label: { fr: "Coton bio" } }],
    }),
  );
}

function generate(
  world: ProductWorld,
  id: string,
  colours: readonly string[],
  formatIds: string[],
) {
  return new GenerateVariantsHandler(
    world.products,
    world.sources,
    world.journal,
    world.uow,
    world.ids,
    world.clock,
    world.publication,
  ).execute(
    new GenerateVariantsCommand(id, {
      sizeIds: sizeIds("S", "M"),
      colourIds: colourIds(...colours),
      formatIds,
      priceCents: 2500,
    }),
  );
}

describe("DraftProductHandler", () => {
  it("verrou, catégorie, racine, écriture, puis deux faits : le produit et sa déclinaison", async () => {
    const world = productWorld();

    const id = await draft(world);

    const code = world.products.rows.get(id)?.code ?? "";
    expect(world.calls).toEqual(["lock", "category:cat-tees", `code:${code}`, `save:${id}`]);
    expect(world.journal.types()).toEqual([
      "folie_shop_product.drafted",
      "folie_shop_variant.added",
    ]);
    expect(world.journal.facts[1]?.payload).toMatchObject({
      productId: id,
      categoryId: "cat-tees",
      sizeId: null,
      priceCents: null,
    });
  });

  it("rejoué avec la même clé d'intention, ne crée qu'un produit", async () => {
    const world = productWorld();

    expect(await draft(world)).toBe(await draft(world));
    expect(world.products.saves).toBe(1);
  });

  it("refuse en 404 une catégorie inconnue, en 409 une archivée, sans rien écrire", async () => {
    const world = productWorld();

    await expect(draft(world, "nope", "a")).rejects.toThrow(ProductCategoryNotFoundError);
    await expect(draft(world, "cat-old", "b")).rejects.toThrow(ProductCategoryNotActiveError);
    expect(world.products.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });
});

describe("DraftProductHandler — né avec ses axes", () => {
  it("lit la grille et les couleurs sous le verrou, naît sans déclinaison, un seul fait", async () => {
    const world = productWorld();

    const id = await draft(world, "cat-tees", "k", {
      sizeChartId: "chart-adult",
      colourIds: colourIds("Noir"),
      formats: [],
    });

    const code = world.products.rows.get(id)?.code ?? "";
    expect(world.calls.slice(0, 5)).toEqual([
      "lock",
      "category:cat-tees",
      `code:${code}`,
      "chart:chart-adult",
      "colours",
    ]);
    expect(world.products.rows.get(id)?.variants).toEqual([]);
    expect(world.journal.types()).toEqual(["folie_shop_product.drafted"]);
  });

  it("génère ensuite : la première devient la défaut, et chaque fait dit taille, couleur et format en clair", async () => {
    const world = productWorld();
    const id = await draft(world, "cat-tees", "k", {
      sizeChartId: "chart-adult",
      colourIds: colourIds("Noir"),
      formats: [{ label: { fr: "Coton bio" } }],
    });
    const formatId = world.products.rows.get(id)?.formats[0]?.id ?? "";

    const created = await generate(world, id, ["Noir"], [formatId]);

    expect(world.products.rows.get(id)?.defaultVariantId).toBe(created[0]);
    expect(world.journal.facts.at(-1)?.payload).toMatchObject({
      sizeId: "size-M",
      sizeCode: "M",
      colourId: "colour-Noir",
      colour: "Noir",
      formatId,
      format: "Coton bio",
      priceCents: 2500,
    });
  });
});

describe("Gestes du produit : la catégorie sous le verrou de l'arbre", () => {
  it("déplacer prend le verrou, charge le produit, lit les catégories, puis écrit", async () => {
    const world = productWorld();
    const id = await draft(world);
    world.calls.length = 0;

    await new MoveProductHandler(
      world.products,
      world.categories,
      world.lock,
      world.journal,
      world.uow,
      world.publication,
    ).execute(new MoveProductCommand(id, "cat-mugs"));

    expect(world.calls).toEqual([
      "lock",
      `load:${id}`,
      "category:cat-mugs",
      "category:cat-tees",
      `save:${id}`,
    ]);
    expect(world.journal.facts.at(-1)?.payload).toMatchObject({ from: "T-shirts", to: "Mugs" });
  });

  it("restaurer lit la catégorie sous le verrou et refuse si elle est archivée", async () => {
    const world = productWorld();
    const id = await draft(world);
    await new ArchiveProductHandler(
      world.products,
      world.journal,
      world.uow,
      world.publication,
    ).execute(new ArchiveProductCommand(id));
    world.categories.rows.set("cat-tees", { id: "cat-tees", name: "T-shirts", status: "archived" });
    world.calls.length = 0;
    const restore = new RestoreProductHandler(
      world.products,
      world.categories,
      world.lock,
      world.journal,
      world.uow,
      world.publication,
    );

    await expect(restore.execute(new RestoreProductCommand(id))).rejects.toThrow(
      ProductCategoryNotActiveError,
    );
    expect(world.calls).toEqual(["lock", `load:${id}`, "category:cat-tees"]);
  });

  it("supprimer depuis l'archive journalise la racine ; rejoué, 404", async () => {
    const world = productWorld();
    const id = await draft(world);
    await new ArchiveProductHandler(
      world.products,
      world.journal,
      world.uow,
      world.publication,
    ).execute(new ArchiveProductCommand(id));
    const remove = new DeleteProductHandler(
      world.products,
      world.journal,
      world.uow,
      world.publication,
    );

    await remove.execute(new DeleteProductCommand(id));

    expect(world.journal.facts.at(-1)).toMatchObject({
      type: "folie_shop_product.deleted",
      payload: { code: world.products.rows.get(id)?.code },
    });
    await expect(remove.execute(new DeleteProductCommand(id))).rejects.toThrow(
      ProductNotFoundError,
    );
  });
});

describe("Génération et prix", () => {
  it("génère : lit la grille et les couleurs après le produit, écrit, un fait par déclinaison", async () => {
    const world = productWorld();
    const id = await draft(world);
    await declareTeeAxes(world, id);
    const formatId = world.products.rows.get(id)?.formats[0]?.id ?? "";
    world.calls.length = 0;
    world.journal.facts.length = 0;

    const created = await generate(world, id, ["Noir", "Blanc"], [formatId]);

    expect(created).toHaveLength(4);
    expect(world.calls).toEqual([`load:${id}`, "chart:chart-adult", "colours", `save:${id}`]);
    expect(world.journal.types()).toEqual(Array(4).fill("folie_shop_variant.added"));
    expect(world.products.history).toHaveLength(4);
  });

  it("rejouée, ne crée rien, n'écrit rien, ne journalise rien", async () => {
    const world = productWorld();
    const id = await draft(world);
    await declareTeeAxes(world, id);
    const formatId = world.products.rows.get(id)?.formats[0]?.id ?? "";
    await generate(world, id, ["Noir"], [formatId]);
    const saves = world.products.saves;
    const facts = world.journal.facts.length;

    expect(await generate(world, id, ["Noir"], [formatId])).toEqual([]);
    expect(world.products.saves).toBe(saves);
    expect(world.journal.facts).toHaveLength(facts);
  });

  it("prix en lot : un fait et une ligne d'historique par déclinaison, refus d'une étrangère", async () => {
    const world = productWorld();
    const id = await draft(world);
    await declareTeeAxes(world, id);
    const formatId = world.products.rows.get(id)?.formats[0]?.id ?? "";
    const created = await generate(world, id, ["Noir"], [formatId]);
    const lot = new ChangeVariantPricesHandler(
      world.products,
      world.sources,
      world.journal,
      world.uow,
      world.clock,
      world.publication,
    );
    world.journal.facts.length = 0;

    await lot.execute(new ChangeVariantPricesCommand(id, created, 2900));

    expect(world.journal.facts.map((fact) => fact.payload["fromCents"])).toEqual([2500, 2500]);
    expect(world.products.history.slice(-2)).toEqual(
      created.map((variantId) => ({
        variantId,
        at: world.clock.now(),
        fromCents: 2500,
        toCents: 2900,
      })),
    );
    await expect(
      lot.execute(new ChangeVariantPricesCommand(id, ["ailleurs"], 3000)),
    ).rejects.toThrow(VariantOfAnotherProductError);
  });

  it("changer le défaut journalise l'ancien et le nouveau SKU", async () => {
    const world = productWorld();
    const id = await draft(world);
    await declareTeeAxes(world, id);
    const formatId = world.products.rows.get(id)?.formats[0]?.id ?? "";
    const [first] = await generate(world, id, ["Noir"], [formatId]);

    await new SetDefaultVariantHandler(
      world.products,
      world.journal,
      world.uow,
      world.publication,
    ).execute(new SetDefaultVariantCommand(id, first ?? ""));

    const row = world.products.rows.get(id);
    expect(row?.defaultVariantId).toBe(first);
    expect(world.journal.facts.at(-1)).toMatchObject({
      type: "folie_shop_product.default_variant_changed",
      payload: { from: row?.variants[0]?.sku, to: row?.variants[1]?.sku },
    });
  });
});
