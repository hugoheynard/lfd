/**
 * E2E de **la vitrine filtrée** de la Folie Shop (`documentation/folie-shop/plan-catalogue.md`,
 * § 6.3, lot C8) : la projection `listing_variant` et la lecture `ListingReader`.
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : la
 * projection se récrit dans la transaction des VRAIS gestes (publier,
 * dépublier, prix, arrêt) ; la reconstruction la rétablit depuis les
 * produits ; le SQL des filtres et des comptes tient sur la vraie base ; le
 * nombre de requêtes d'une liste ne grandit pas avec le nombre de produits ;
 * les faits durables partent dans la boîte d'envoi avec le geste.
 */
import { ListingReader, type ListingQuery } from "../src/folie-shop/catalogue/channels/index.js";
import { FolieShopCatalogueModule } from "../src/folie-shop/catalogue/catalogue.module.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { Journal } from "../src/platform/journal/journal.js";
import { SchemaOpsCounter } from "../src/platform/database/schema-ops.counter.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { PRODUCTS, shelfScene } from "./folie-shop-shelf-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: MediaStore, value: new InMemoryMediaStore() }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const { admin, category, onlineMug, wardrobe, onlineTee } = shelfScene(() => ctx);

const NO_FILTER = {
  sizeCodes: [],
  colourIds: [],
  fibres: [],
  formats: [],
  fits: [],
  minPriceCents: null,
  maxPriceCents: null,
} as const;

function inCategory(
  categoryId: string,
  extra: Partial<ListingQuery["filters"]> = {},
): ListingQuery {
  return {
    scope: { kind: "category", categoryId, sort: "price_asc" },
    filters: { ...NO_FILTER, ...extra },
    page: { offset: 0, limit: 20 },
  };
}

const listing = () => ctx.app.get(ListingReader);
const rowsOf = (productId: string) =>
  ctx.prisma.folieShopListingVariant.findMany({ where: { productId }, orderBy: { sku: "asc" } });

describe("Folie Shop — la projection suit les gestes", () => {
  it("entre à la publication, suit le prix et l'arrêt, sort à la dépublication", async () => {
    const tees = await category("t-shirts", ["size", "colour"]);
    const room = await wardrobe(["S", "M"], ["Noir", "Vert"]);
    const tee = await onlineTee(tees, "tee", room, {
      sizes: ["S", "M"],
      colours: ["Noir", "Vert"],
      priceCents: 2500,
      fit: "oversized",
    });
    expect(await rowsOf(tee.id)).toHaveLength(4);
    expect((await rowsOf(tee.id))[0]).toMatchObject({ categoryId: tees, fit: "oversized" });

    const [first, second] = tee.variants;
    await admin()
      .patch(`${PRODUCTS}/${tee.id}/variants/${String(first?.id)}/price`)
      .send({ priceCents: 1900 })
      .expect(204);
    await admin()
      .post(`${PRODUCTS}/${tee.id}/variants/${String(second?.id)}/discontinue`)
      .expect(204);
    const rows = await rowsOf(tee.id);
    expect(rows).toHaveLength(3);
    expect(rows.find((row) => row.variantId === first?.id)?.priceCents).toBe(1900);

    await admin().post(`${PRODUCTS}/${tee.id}/unpublish`).expect(204);
    expect(await rowsOf(tee.id)).toEqual([]);
  });

  it("un brouillon n'y entre pas, même quand on lui pose un prix", async () => {
    const mugs = await category("mugs");
    const mug = await onlineMug(mugs, "mug-a", 1200);
    await admin().post(`${PRODUCTS}/${mug.id}/unpublish`).expect(204);
    await admin()
      .patch(`${PRODUCTS}/${mug.id}/variants/${String(mug.variants[0]?.id)}/price`)
      .send({ priceCents: 1500 })
      .expect(204);

    expect(await rowsOf(mug.id)).toEqual([]);
  });

  it("la reconstruction rétablit une projection vidée, et ôte ce qui n'est plus en ligne", async () => {
    const mugs = await category("mugs");
    const online = await onlineMug(mugs, "mug-a", 1200);
    const offline = await onlineMug(mugs, "mug-b", 1500);
    await admin().post(`${PRODUCTS}/${offline.id}/unpublish`).expect(204);
    await ctx.prisma.folieShopListingVariant.deleteMany({});
    await ctx.prisma.folieShopListingVariant.create({
      data: {
        variantId: "stale",
        productId: offline.id,
        categoryId: mugs,
        sku: "X",
        priceCents: 1,
      },
    });

    await admin().post("/folie-shop/admin/listing/rebuild").expect(204);
    await admin().post("/folie-shop/admin/listing/rebuild").expect(204);

    expect((await rowsOf(online.id)).map((row) => row.priceCents)).toEqual([1200]);
    expect(await rowsOf(offline.id)).toEqual([]);
  });

  it("la reconstruction est gardée par le droit du catalogue", async () => {
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-vitrine", "comptoir-seul");
    await counter.agent.post("/folie-shop/admin/listing/rebuild").expect(403);
  });

  it("la mise en ligne et le prix partent dans la boîte d'envoi, avec le geste", async () => {
    const mugs = await category("mugs");
    const mug = await onlineMug(mugs, "mug-a", 1200);

    const facts = await ctx.prisma.outboxMessage.findMany({
      where: { type: { startsWith: "folie_shop_" } },
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
    });
    expect(facts.map((fact) => fact.type)).toEqual([
      "folie_shop_product.slug_changed",
      "folie_shop_variant.added",
      "folie_shop_variant.price_changed",
      "folie_shop_product.published",
    ]);
    expect(facts.at(-1)?.payload).toMatchObject({ subjectId: mug.id, categoryId: mugs });
  });
});

describe("Folie Shop — le journal du catalogue annonce, quel que soit le geste", () => {
  const reordered = {
    type: "folie_shop_collection.reordered",
    subjectType: "folie_shop_collection",
    subjectId: "col-x",
    payload: { subjectLabel: "Noël", productIds: ["p1"], count: 1 },
  } as const;

  it("tout ce qui injecte `Journal` dans le catalogue écrit un fait durable dans la boîte d'envoi", async () => {
    const journal = ctx.app.select(FolieShopCatalogueModule).get(Journal, { strict: true });

    await ctx.app.get(UnitOfWork).run(() => journal.append(reordered));

    const facts = await ctx.prisma.outboxMessage.findMany({ where: { type: reordered.type } });
    expect(facts.map((fact) => fact.payload)).toEqual([
      { subjectId: "col-x", ...reordered.payload },
    ]);
  });

  it("hors d'une transaction, le fait est refusé : l'annonce ne survit pas à un geste annulé", async () => {
    const journal = ctx.app.select(FolieShopCatalogueModule).get(Journal, { strict: true });

    await expect(journal.append(reordered)).rejects.toThrow();
    expect(await ctx.prisma.outboxMessage.count({ where: { type: reordered.type } })).toBe(0);
  });
});

describe("Folie Shop — la liste filtrée et ses comptes", () => {
  it("filtre par taille et couleur sur UNE déclinaison, et compte chaque valeur sous les autres filtres", async () => {
    const tees = await category("t-shirts", ["size", "colour"]);
    const room = await wardrobe(["S", "M", "L"], ["Noir", "Vert"]);
    await onlineTee(tees, "noir-s", room, { sizes: ["S"], colours: ["Noir"], priceCents: 2000 });
    await onlineTee(tees, "vert-m", room, { sizes: ["M"], colours: ["Vert"], priceCents: 3000 });
    await onlineTee(tees, "tout", room, {
      sizes: ["S", "M", "L"],
      colours: ["Noir", "Vert"],
      priceCents: 2500,
      fit: "regular",
    });
    const vert = room.colours["Vert"] ?? "";

    const page = await listing().list(inCategory(tees, { sizeCodes: ["S"], colourIds: [vert] }));

    expect(page?.products.map((card) => card.slug)).toEqual(["tout"]);
    expect(page?.total).toBe(1);
    // Les tailles se comptent sous le filtre couleur seul : « vert » en S, M, L.
    expect(page?.facets.sizes).toEqual([
      { value: "S", products: 1 },
      { value: "M", products: 2 },
      { value: "L", products: 1 },
    ]);
    // Les couleurs se comptent sous le filtre taille seul.
    expect(page?.facets.colours.map((count) => [count.value.name.fr, count.products])).toEqual([
      ["Noir", 2],
      ["Vert", 1],
    ]);
    expect(page?.facets.fits).toEqual([
      { value: { code: "regular", label: "droite" }, products: 1 },
    ]);
  });

  it("trie par prix « à partir de » et par nouveauté, filtre une fourchette, pagine", async () => {
    const mugs = await category("mugs");
    await onlineMug(mugs, "cher", 3000);
    await onlineMug(mugs, "moyen", 2000);
    await onlineMug(mugs, "doux", 1000);
    const query = inCategory(mugs);

    const byPrice = await listing().list(query);
    const newest = await listing().list({
      ...query,
      scope: { kind: "category", categoryId: mugs, sort: "newest" },
    });
    const ranged = await listing().list(inCategory(mugs, { minPriceCents: 1500 }));
    const second = await listing().list({ ...query, page: { offset: 1, limit: 1 } });

    expect(byPrice?.products.map((card) => card.slug)).toEqual(["doux", "moyen", "cher"]);
    expect(newest?.products.map((card) => card.slug)).toEqual(["doux", "moyen", "cher"]);
    expect(ranged?.products.map((card) => card.slug)).toEqual(["moyen", "cher"]);
    expect(ranged?.facets.price).toEqual({ minCents: 1000, maxCents: 3000 });
    expect(second?.products.map((card) => card.slug)).toEqual(["moyen"]);
    expect(second?.total).toBe(3);
    expect(byPrice?.products[0]).toMatchObject({ fromPriceCents: 1000, toPriceCents: 1000 });
    expect(byPrice?.products[0]?.imageUrl).toEqual(expect.any(String));
  });

  it("ne liste pas une catégorie archivée", async () => {
    const mugs = await category("mugs");
    await admin().post(`/folie-shop/admin/categories/${mugs}/archive`).expect(204);

    expect(await listing().list(inCategory(mugs))).toBeNull();
  });

  it("lit une liste en un nombre de requêtes qui ne grandit pas avec le nombre de produits", async () => {
    const mugs = await category("mugs");
    const counter = ctx.app.get(SchemaOpsCounter);
    const cost = async () => {
      const before = counter.total();
      await listing().list(inCategory(mugs));
      return counter.total() - before;
    };
    await onlineMug(mugs, "mug-0", 1000);
    const few = await cost();
    for (let n = 1; n <= 24; n += 1) {
      await onlineMug(mugs, `mug-${String(n)}`, 1000 + n);
    }

    const many = await cost();
    const page = await listing().list(inCategory(mugs));

    expect(page?.products).toHaveLength(20);
    expect(page?.total).toBe(25);
    expect(many).toBe(few);
    expect(many).toBeLessThanOrEqual(4);
  });
});
