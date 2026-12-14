/**
 * E2E de **ce que le catalogue de la Folie Shop sait répondre**
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.9, § 5.10, § 5.11, § 6,
 * lot C8) : les lectures publiées de `catalogue/channels/`, lues par leurs
 * ports sur la vraie base. La liste filtrée a son e2e (`folie-shop-listing`).
 *
 * Ce que ces e2e éprouvent : une adresse se résout en fiche ou en
 * redirection sur les vraies tables ; une collection se montre selon son
 * statut et sa fenêtre au `Clock`, ses seuls produits en ligne dans l'ordre
 * choisi ; le prix de référence se lit sur l'historique réel ; le snapshot
 * porte le colis effectif et le taux unique ; un SKU dit s'il se vend.
 */
import {
  PublishedCollectionReader,
  PublishedProductReader,
  ReferencePriceReader,
  SellableVariantsReader,
  VariantSnapshotReader,
} from "../src/folie-shop/catalogue/channels/index.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { COLLECTIONS } from "./folie-shop-collection-scene.js";
import { PRODUCTS, shelfScene } from "./folie-shop-shelf-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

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

async function collection(slug: string, productIds: readonly string[]): Promise<string> {
  const response = await admin()
    .post(COLLECTIONS)
    .set(INTENT_KEY, freshIntent())
    .send({ name: { fr: slug }, slug })
    .expect(201);
  const id = jsonBody<{ id: string }>(response).id;
  for (const productId of productIds) {
    await admin().post(`${COLLECTIONS}/${id}/products`).send({ productId }).expect(204);
  }
  return id;
}

describe("PublishedProductReader — la fiche par son adresse", () => {
  it("rend la fiche d'un produit en ligne, la redirection d'une ancienne adresse, rien d'un brouillon", async () => {
    const tees = await category("t-shirts", ["size", "colour"]);
    const room = await wardrobe(["S", "M"], ["Noir"]);
    const tee = await onlineTee(tees, "tee", room, {
      sizes: ["S", "M"],
      colours: ["Noir"],
      priceCents: 2500,
    });
    await admin().patch(`${PRODUCTS}/${tee.id}/slug`).send({ slug: "tee-folie" }).expect(204);
    const reader = ctx.app.get(PublishedProductReader);

    const page = await reader.bySlug("tee-folie");
    expect(await reader.bySlug("tee")).toEqual({ kind: "redirect", to: "tee-folie" });
    expect(page?.kind).toBe("product");
    if (page?.kind !== "product") return;
    expect(page.product.variants.map((variant) => variant.size?.code)).toEqual(["S", "M"]);
    expect(page.product.variants[0]?.colour).toMatchObject({ name: { fr: "Noir" } });
    expect(page.product.media.colours).toHaveLength(1);

    await admin().post(`${PRODUCTS}/${tee.id}/unpublish`).expect(204);
    expect(await reader.bySlug("tee-folie")).toBeNull();
    expect(await reader.bySlug("inconnue")).toBeNull();
  });
});

describe("PublishedCollectionReader — la collection montrée", () => {
  it("rend ses seuls produits en ligne, dans l'ordre choisi", async () => {
    const mugs = await category("mugs");
    const a = await onlineMug(mugs, "mug-a", 1000);
    const b = await onlineMug(mugs, "mug-b", 2000);
    const c = await onlineMug(mugs, "mug-c", 3000);
    const id = await collection("noel", [a.id, b.id, c.id]);
    await admin()
      .patch(`${COLLECTIONS}/${id}/products/order`)
      .send({ productIds: [c.id, a.id, b.id] })
      .expect(204);
    await admin().post(`${PRODUCTS}/${a.id}/unpublish`).expect(204);

    const shown = await ctx.app.get(PublishedCollectionReader).bySlug("noel");

    expect(shown?.kind).toBe("collection");
    if (shown?.kind !== "collection") return;
    expect(shown.collection.products.map((card) => card.slug)).toEqual(["mug-c", "mug-b"]);
  });

  it("ne montre pas une collection avant sa fenêtre, ni archivée", async () => {
    const reader = ctx.app.get(PublishedCollectionReader);
    const later = await collection("plus-tard", []);
    await admin()
      .patch(`${COLLECTIONS}/${later}/schedule`)
      .send({ startsAt: daysAgo(-2), endsAt: null })
      .expect(204);
    const now = await collection("maintenant", []);
    await admin()
      .patch(`${COLLECTIONS}/${now}/schedule`)
      .send({ startsAt: daysAgo(2), endsAt: daysAgo(-2) })
      .expect(204);
    const archived = await collection("rangee", []);
    await admin().post(`${COLLECTIONS}/${archived}/archive`).expect(204);

    expect(await reader.bySlug("plus-tard")).toBeNull();
    expect((await reader.bySlug("maintenant"))?.kind).toBe("collection");
    expect(await reader.bySlug("rangee")).toBeNull();
  });
});

describe("Les lectures par lot de SKU", () => {
  it("le prix de référence est le plus bas des 30 jours, et rien avant le premier prix", async () => {
    const mugs = await category("mugs");
    const mug = await onlineMug(mugs, "mug-a", 2500);
    const variant = mug.variants[0];
    for (const priceCents of [1900, 2900]) {
      await admin()
        .patch(`${PRODUCTS}/${mug.id}/variants/${String(variant?.id)}/price`)
        .send({ priceCents })
        .expect(204);
    }
    const reader = ctx.app.get(ReferencePriceReader);
    const sku = String(variant?.sku);

    const now = await reader.lowestBefore([sku, "FS-INCONNU-01"], new Date(daysAgo(-1)));
    const before = await reader.lowestBefore([sku], new Date(daysAgo(1)));

    expect(now).toEqual(new Map([[sku, 1900]]));
    expect(before).toEqual(new Map([[sku, null]]));
  });

  it("le snapshot porte le nom, la taille, la couleur, le prix, le taux et le colis de la catégorie", async () => {
    const tees = await category("t-shirts", ["size", "colour"]);
    const room = await wardrobe(["M"], ["Noir"]);
    const tee = await onlineTee(tees, "tee", room, {
      sizes: ["M"],
      colours: ["Noir"],
      priceCents: 2500,
    });
    const sku = String(tee.variants[0]?.sku);

    const snapshots = await ctx.app.get(VariantSnapshotReader).snapshotsOf([sku, "FS-INCONNU-01"]);

    expect([...snapshots.keys()]).toEqual([sku]);
    expect(snapshots.get(sku)).toMatchObject({
      productName: { fr: "T-shirt tee" },
      sizeCode: "M",
      colourName: { fr: "Noir" },
      priceCents: 2500,
      vatRateBasisPoints: 2000,
      parcel: { weightGrams: 180, lengthMm: 300, widthMm: 200, heightMm: 20 },
    });
  });

  it("dit d'un SKU s'il se vend : en ligne et actif, arrêté, produit dépublié, inconnu", async () => {
    const tees = await category("t-shirts", ["size", "colour"]);
    const room = await wardrobe(["S", "M"], ["Noir"]);
    const tee = await onlineTee(tees, "tee", room, {
      sizes: ["S", "M"],
      colours: ["Noir"],
      priceCents: 2500,
    });
    const [first, second] = tee.variants.map((variant) => variant.sku);
    await admin()
      .post(`${PRODUCTS}/${tee.id}/variants/${String(tee.variants[1]?.id)}/discontinue`)
      .expect(204);
    const reader = ctx.app.get(SellableVariantsReader);

    const online = await reader.sellabilityOf([String(first), String(second), "FS-INCONNU-01"]);
    await admin().post(`${PRODUCTS}/${tee.id}/unpublish`).expect(204);
    const offline = await reader.sellabilityOf([String(first)]);

    expect(online.get(String(first))).toEqual({
      active: true,
      productPublished: true,
      sellable: true,
    });
    expect(online.get(String(second))).toMatchObject({ active: false, sellable: false });
    expect(online.has("FS-INCONNU-01")).toBe(false);
    expect(offline.get(String(first))).toMatchObject({ productPublished: false, sellable: false });
  });
});
