import { DraftProductCommand, DraftProductHandler } from "../../lifecycle/draft-product.js";
import { RenameProductCommand, RenameProductHandler } from "../../lifecycle/rename-product.js";
import { SetColourMediaCommand, SetColourMediaHandler } from "../../media/set-colour-media.js";
import {
  GetPublicationGapsHandler,
  GetPublicationGapsQuery,
} from "../../publication/get-publication-gaps.js";
import { PublishProductCommand, PublishProductHandler } from "../../publication/publish-product.js";
import {
  UnpublishProductCommand,
  UnpublishProductHandler,
} from "../../publication/unpublish-product.js";
import {
  ChangeProductSlugCommand,
  ChangeProductSlugHandler,
} from "../../seo/change-product-slug.js";
import { SetProductSeoCommand, SetProductSeoHandler } from "../../seo/set-product-seo.js";
import { draft, TEES } from "../../domain/entities/__tests__/product-fixtures.js";
import { readyTee, skuOf, TEXTILE } from "../../domain/entities/__tests__/publication-fixtures.js";
import {
  ProductNotPublishableError,
  ProductNotPublishedError,
  ProductSlugTakenError,
  PublishedProductWouldBreakError,
} from "../../domain/errors/publication-errors.js";
import { InMemoryImageLibrary } from "./presentation-doubles.js";
import { productWorld, type ProductWorld } from "./product-doubles.js";

/** Un t-shirt complet rangé, sous le gabarit Textile. */
function seeded(): ProductWorld {
  const world = productWorld();
  world.requirements.rows.set(TEES.id, TEXTILE);
  world.products.seed(readyTee());
  return world;
}

const publish = (world: ProductWorld) =>
  new PublishProductHandler(world.products, world.journal, world.uow, world.publication);

const unpublish = (world: ProductWorld) =>
  new UnpublishProductHandler(world.products, world.journal, world.uow, world.publication);

const changeSlug = (world: ProductWorld) =>
  new ChangeProductSlugHandler(
    world.products,
    world.slugs,
    world.journal,
    world.uow,
    world.publication,
  );

describe("PublishProductHandler", () => {
  it("met en ligne et journalise l'adresse, la catégorie et les déclinaisons en vente", async () => {
    const world = seeded();

    await publish(world).execute(new PublishProductCommand("prod-1"));

    expect(world.products.rows.get("prod-1")?.status).toBe("published");
    const tee = readyTee();
    expect(world.journal.facts).toHaveLength(1);
    expect(world.journal.facts[0]).toMatchObject({
      type: "folie_shop_product.published",
      subjectType: "folie_shop_product",
      payload: {
        subjectLabel: "T-shirt Folie",
        categoryId: TEES.id,
        slug: "t-shirt-folie",
        category: "T-shirts",
        count: 4,
        skus: [
          skuOf(tee, "S", "Noir"),
          skuOf(tee, "S", "Vert"),
          skuOf(tee, "M", "Noir"),
          skuOf(tee, "M", "Vert"),
        ],
      },
    });
  });

  it("refuse avec les manques : rien d'écrit, rien de journalisé", async () => {
    const world = productWorld();
    world.products.seed(draft());

    await expect(publish(world).execute(new PublishProductCommand("prod-1"))).rejects.toThrow(
      ProductNotPublishableError,
    );
    expect(world.products.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });

  it("republier un produit en ligne n'écrit rien", async () => {
    const world = seeded();
    await publish(world).execute(new PublishProductCommand("prod-1"));

    await publish(world).execute(new PublishProductCommand("prod-1"));

    expect(world.products.saves).toBe(1);
    expect(world.journal.types()).toEqual(["folie_shop_product.published"]);
  });
});

describe("UnpublishProductHandler", () => {
  it("remet en brouillon et journalise ; un brouillon est refusé", async () => {
    const world = seeded();
    await publish(world).execute(new PublishProductCommand("prod-1"));

    await unpublish(world).execute(new UnpublishProductCommand("prod-1"));

    expect(world.products.rows.get("prod-1")?.status).toBe("draft");
    expect(world.journal.facts[1]).toMatchObject({
      type: "folie_shop_product.unpublished",
      payload: { slug: "t-shirt-folie", category: "T-shirts", count: 4 },
    });
    await expect(unpublish(world).execute(new UnpublishProductCommand("prod-1"))).rejects.toThrow(
      ProductNotPublishedError,
    );
  });
});

describe("La garde d'un produit en ligne, sur le chemin de tous les gestes", () => {
  it("refuse de retirer la dernière image d'une couleur en vente : rien d'écrit", async () => {
    const world = seeded();
    await publish(world).execute(new PublishProductCommand("prod-1"));
    const library = new InMemoryImageLibrary(world.calls);
    const handler = new SetColourMediaHandler(
      world.products,
      library,
      world.sources,
      world.journal,
      world.uow,
      world.publication,
    );

    await expect(
      handler.execute(new SetColourMediaCommand("prod-1", "colour-Vert", [])),
    ).rejects.toThrow(PublishedProductWouldBreakError);
    expect(world.products.saves).toBe(1);
    expect(world.journal.types()).toEqual(["folie_shop_product.published"]);
  });

  it("laisse passer ce qui ne casse rien", async () => {
    const world = seeded();
    await publish(world).execute(new PublishProductCommand("prod-1"));

    await new RenameProductHandler(
      world.products,
      world.journal,
      world.uow,
      world.publication,
    ).execute(new RenameProductCommand("prod-1", { fr: "T-shirt Folie Noir" }));

    expect(world.journal.types()).toEqual([
      "folie_shop_product.published",
      "folie_shop_product.renamed",
    ]);
  });
});

describe("ChangeProductSlugHandler", () => {
  it("change l'adresse d'un produit en ligne et journalise l'ancienne et la nouvelle", async () => {
    const world = seeded();
    await publish(world).execute(new PublishProductCommand("prod-1"));

    await changeSlug(world).execute(new ChangeProductSlugCommand("prod-1", "t-shirt-folie-2026"));

    const row = world.products.rows.get("prod-1");
    expect(row?.slug).toBe("t-shirt-folie-2026");
    expect(row?.formerSlugs).toEqual(["t-shirt-folie"]);
    expect(world.journal.facts[1]).toMatchObject({
      type: "folie_shop_product.slug_changed",
      payload: { from: "t-shirt-folie", to: "t-shirt-folie-2026" },
    });
  });

  it("refuse l'adresse — courante ou ancienne — d'un autre produit, même supprimé", async () => {
    const world = seeded();
    const other = draft("prod-2", "FS-OTHER1");
    other.address.changeSlug("ancien-mug");
    other.address.changeSlug("mug");
    other.archive();
    other.delete();
    world.products.seed(other);

    for (const slug of ["mug", "ancien-mug"]) {
      await expect(
        changeSlug(world).execute(new ChangeProductSlugCommand("prod-1", slug)),
      ).rejects.toThrow(ProductSlugTakenError);
    }
    expect(world.products.saves).toBe(0);
  });

  it("la même adresse ne s'écrit pas", async () => {
    const world = seeded();

    await changeSlug(world).execute(new ChangeProductSlugCommand("prod-1", "t-shirt-folie"));

    expect(world.products.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });
});

describe("SetProductSeoHandler", () => {
  it("pose les textes et les fige en français au journal", async () => {
    const world = seeded();

    await new SetProductSeoHandler(
      world.products,
      world.journal,
      world.uow,
      world.publication,
    ).execute(
      new SetProductSeoCommand("prod-1", { fr: "T-shirt bio Folie", en: "Folie tee" }, null),
    );

    expect(world.journal.facts[0]).toMatchObject({
      type: "folie_shop_product.seo_changed",
      payload: { seoTitle: "T-shirt bio Folie", seoDescription: null },
    });
  });
});

describe("DraftProductHandler — avec une adresse", () => {
  const handler = (world: ProductWorld) =>
    new DraftProductHandler(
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
    );

  it("range l'adresse donnée et la journalise", async () => {
    const world = productWorld();

    const id = await handler(world).execute(
      new DraftProductCommand(
        { name: { fr: "Mug" }, categoryId: TEES.id, slug: "mug-folie" },
        "staff-1",
        "k",
      ),
    );

    expect(world.products.rows.get(id)?.slug).toBe("mug-folie");
    expect(world.journal.types()).toContain("folie_shop_product.slug_changed");
  });

  it("refuse une adresse tenue par un autre produit", async () => {
    const world = seeded();

    await expect(
      handler(world).execute(
        new DraftProductCommand(
          { name: { fr: "Mug" }, categoryId: TEES.id, slug: "t-shirt-folie" },
          "staff-1",
          "k",
        ),
      ),
    ).rejects.toThrow(ProductSlugTakenError);
  });
});

describe("GetPublicationGapsHandler", () => {
  it("rend l'état et la liste des manques, sans rien écrire", async () => {
    const world = productWorld();
    world.products.seed(draft());

    const view = await new GetPublicationGapsHandler(world.products, world.publication).execute(
      new GetPublicationGapsQuery("prod-1"),
    );

    expect(view.status).toBe("draft");
    expect(view.gaps.map((gap) => gap.kind)).toEqual([
      "variants_without_price",
      "variants_without_weight",
      "no_image",
      "slug_missing",
    ]);
    expect(world.products.saves).toBe(0);
  });
});
