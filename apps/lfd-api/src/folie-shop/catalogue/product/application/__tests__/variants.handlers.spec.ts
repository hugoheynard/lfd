import { AddVariantCommand, AddVariantHandler } from "../../variants/add-variant.js";
import {
  ChangeVariantPriceCommand,
  ChangeVariantPriceHandler,
} from "../../variants/change-variant-price.js";
import { DeleteVariantCommand, DeleteVariantHandler } from "../../variants/delete-variant.js";
import {
  DiscontinueVariantCommand,
  DiscontinueVariantHandler,
} from "../../variants/discontinue-variant.js";
import {
  ReactivateVariantCommand,
  ReactivateVariantHandler,
} from "../../variants/reactivate-variant.js";
import { TEES } from "../../domain/entities/__tests__/product-fixtures.js";
import {
  idOf,
  readyTee,
  rules,
  skuOf,
  TEXTILE,
} from "../../domain/entities/__tests__/publication-fixtures.js";
import { PublishedProductWouldBreakError } from "../../domain/errors/publication-errors.js";
import { VariantNotDiscontinuedError } from "../../domain/errors/variant-errors.js";
import type { Product } from "../../domain/entities/product.js";
import { productWorld, type ProductWorld } from "./product-doubles.js";

/** L'ordre attendu d'un geste de déclinaison : chargement, lectures du référentiel, enregistrement. */
const WRITE_ORDER = ["load:prod-1", "chart:chart-adult", "colours", "save:prod-1"];

/** Un t-shirt complet rangé (S, M × Noir, Vert), sous le gabarit Textile ; `prepare` le retouche avant. */
function seeded(prepare: (tee: Product) => void = () => undefined, online = false): ProductWorld {
  const world = productWorld();
  world.requirements.rows.set(TEES.id, TEXTILE);
  const tee = readyTee();
  prepare(tee);
  if (online) {
    tee.publication.publish(rules());
  }
  world.products.seed(tee);
  return world;
}

const tee = readyTee();
const ID = (size: string, colour: string) => idOf(tee, size, colour);
const SKU = (size: string, colour: string) => skuOf(tee, size, colour);

const add = (w: ProductWorld) =>
  new AddVariantHandler(w.products, w.sources, w.journal, w.uow, w.ids, w.clock, w.publication);
const price = (w: ProductWorld) =>
  new ChangeVariantPriceHandler(w.products, w.sources, w.journal, w.uow, w.clock, w.publication);
const discontinue = (w: ProductWorld) =>
  new DiscontinueVariantHandler(w.products, w.sources, w.journal, w.uow, w.publication);
const reactivate = (w: ProductWorld) =>
  new ReactivateVariantHandler(w.products, w.sources, w.journal, w.uow, w.publication);
const remove = (w: ProductWorld) =>
  new DeleteVariantHandler(w.products, w.sources, w.journal, w.uow, w.publication);

/** Le fait riche d'une déclinaison : produit, catégorie, axes par identifiant et libellé, prix. */
function richFact(type: string, size: string, colour: string, priceCents: number | null) {
  return {
    type,
    subjectType: "folie_shop_variant",
    payload: {
      productId: "prod-1",
      product: "T-shirt Folie",
      categoryId: TEES.id,
      sizeId: `size-${size}`,
      colourId: `colour-${colour}`,
      sizeCode: size,
      colour,
      format: null,
      priceCents,
    },
  };
}

describe("AddVariantHandler", () => {
  it("charge, lit le référentiel, enregistre, et journalise une déclinaison riche", async () => {
    const world = seeded();

    const id = await add(world).execute(
      new AddVariantCommand("prod-1", {
        sizeId: "size-L",
        colourId: "colour-Noir",
        formatId: null,
        priceCents: 2700,
      }),
    );

    expect(world.calls).toEqual(WRITE_ORDER);
    expect(world.products.rows.get("prod-1")?.variants.some((v) => v.id === id)).toBe(true);
    expect(world.journal.facts).toHaveLength(1);
    expect(world.journal.facts[0]).toMatchObject(
      richFact("folie_shop_variant.added", "L", "Noir", 2700),
    );
  });

  it("sur un produit en ligne, refuse une déclinaison sans prix : rien d'écrit", async () => {
    const world = seeded(undefined, true);

    await expect(
      add(world).execute(
        new AddVariantCommand("prod-1", {
          sizeId: "size-L",
          colourId: "colour-Noir",
          formatId: null,
          priceCents: null,
        }),
      ),
    ).rejects.toThrow(PublishedProductWouldBreakError);
    expect(world.products.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });

  it("sur un produit en ligne, accepte une déclinaison complète", async () => {
    const world = seeded(undefined, true);

    await add(world).execute(
      new AddVariantCommand("prod-1", {
        sizeId: "size-L",
        colourId: "colour-Vert",
        formatId: null,
        priceCents: 2500,
      }),
    );

    expect(world.products.saves).toBe(1);
  });
});

describe("ChangeVariantPriceHandler", () => {
  it("journalise l'ancien et le nouveau prix, et l'inscrit à l'historique", async () => {
    const world = seeded();

    await price(world).execute(new ChangeVariantPriceCommand("prod-1", ID("S", "Noir"), 2900));

    expect(world.calls).toEqual(WRITE_ORDER);
    const fact = richFact("folie_shop_variant.price_changed", "S", "Noir", 2900);
    expect(world.journal.facts[0]).toMatchObject({
      ...fact,
      payload: { ...fact.payload, subjectLabel: SKU("S", "Noir"), fromCents: 2500 },
    });
    expect(world.products.history).toEqual([
      expect.objectContaining({ variantId: ID("S", "Noir"), fromCents: 2500, toCents: 2900 }),
    ]);
  });

  it("le même prix n'écrit rien", async () => {
    const world = seeded();

    await price(world).execute(new ChangeVariantPriceCommand("prod-1", ID("S", "Noir"), 2500));

    expect(world.products.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });

  it("change le prix d'un produit en ligne : ça ne casse rien", async () => {
    const world = seeded(undefined, true);

    await price(world).execute(new ChangeVariantPriceCommand("prod-1", ID("M", "Vert"), 3100));

    expect(world.journal.types()).toEqual(["folie_shop_variant.price_changed"]);
  });
});

describe("DiscontinueVariantHandler", () => {
  it("arrête la déclinaison et journalise un fait riche", async () => {
    const world = seeded();

    await discontinue(world).execute(new DiscontinueVariantCommand("prod-1", ID("M", "Vert")));

    expect(world.calls).toEqual(WRITE_ORDER);
    expect(world.journal.facts[0]).toMatchObject(
      richFact("folie_shop_variant.discontinued", "M", "Vert", 2500),
    );
  });

  it("arrêter une arrêtée n'écrit rien", async () => {
    const world = seeded((t) => t.discontinueVariant(idOf(t, "M", "Vert")));

    await discontinue(world).execute(new DiscontinueVariantCommand("prod-1", ID("M", "Vert")));

    expect(world.products.saves).toBe(0);
  });

  it("arrête une déclinaison d'un produit en ligne : ça ne casse rien", async () => {
    const world = seeded(undefined, true);

    await discontinue(world).execute(new DiscontinueVariantCommand("prod-1", ID("M", "Vert")));

    expect(world.products.rows.get("prod-1")?.status).toBe("published");
  });
});

describe("ReactivateVariantHandler", () => {
  it("remet en vente et journalise un fait riche", async () => {
    const world = seeded((t) => t.discontinueVariant(idOf(t, "M", "Vert")));

    await reactivate(world).execute(new ReactivateVariantCommand("prod-1", ID("M", "Vert")));

    expect(world.calls).toEqual(WRITE_ORDER);
    expect(world.journal.facts[0]).toMatchObject(
      richFact("folie_shop_variant.reactivated", "M", "Vert", 2500),
    );
  });

  it("sur un produit en ligne, refuse de remettre en vente une couleur sans image", async () => {
    const world = seeded((t) => {
      t.discontinueVariant(idOf(t, "S", "Vert"));
      t.discontinueVariant(idOf(t, "M", "Vert"));
      t.presentation.setColourMedia("colour-Vert", [], "Vert");
    }, true);

    await expect(
      reactivate(world).execute(new ReactivateVariantCommand("prod-1", ID("M", "Vert"))),
    ).rejects.toThrow(PublishedProductWouldBreakError);
    expect(world.products.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });
});

describe("DeleteVariantHandler", () => {
  it("supprime une arrêtée et journalise un fait riche", async () => {
    const world = seeded((t) => t.discontinueVariant(idOf(t, "M", "Vert")));

    await remove(world).execute(new DeleteVariantCommand("prod-1", ID("M", "Vert")));

    expect(world.calls).toEqual(WRITE_ORDER);
    expect(world.journal.facts[0]).toMatchObject(
      richFact("folie_shop_variant.deleted", "M", "Vert", 2500),
    );
  });

  it("refuse une déclinaison en vente : rien d'écrit", async () => {
    const world = seeded();

    await expect(
      remove(world).execute(new DeleteVariantCommand("prod-1", ID("M", "Vert"))),
    ).rejects.toThrow(VariantNotDiscontinuedError);
    expect(world.products.saves).toBe(0);
  });

  it("supprime une arrêtée d'un produit en ligne : ça ne casse rien", async () => {
    const world = seeded((t) => t.discontinueVariant(idOf(t, "M", "Vert")), true);

    await remove(world).execute(new DeleteVariantCommand("prod-1", ID("M", "Vert")));

    expect(world.journal.types()).toEqual(["folie_shop_variant.deleted"]);
  });
});
