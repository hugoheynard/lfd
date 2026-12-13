/**
 * E2E de l'**adresse et de la mise en ligne** d'un produit de la Folie Shop,
 * sous `/folie-shop/admin/products` (`documentation/folie-shop/plan-catalogue.md`,
 * § 5.6, § 5.7, § 5.9, lot C6).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : la
 * règle de publication lit le VRAI gabarit de la catégorie et les vraies
 * galeries ; le refus sort en 409 avec chaque manque nommé, et la liste se
 * relit en données ; deux saisies simultanées sur la même adresse n'en
 * gardent qu'une (clé primaire de `product_slug`) ; une ancienne adresse se
 * résout en redirection par l'adaptateur réel ; un produit en ligne sans
 * adresse est refusé par la base ; la route est gardée par
 * `folie_shop_catalogue` ; chaque geste laisse son fait au journal.
 */
import { ProductSlugResolver } from "../src/folie-shop/catalogue/product/domain/ports/product-slug-resolver.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const PRODUCTS = "/folie-shop/admin/products";

interface GapsView {
  readonly status: string;
  readonly gaps: readonly {
    readonly kind: string;
    readonly message: string;
    readonly skus?: readonly string[];
    readonly colours?: readonly { readonly id: string; readonly name: string }[];
  }[];
}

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

const admin = () => ctx.asSub(E2E_STAFF_SUB);

/** Un PNG minimal et valide ; la largeur rend chaque image distincte (l'URL est le hachage). */
async function deposit(width: number): Promise<string> {
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(600, 20);
  const response = await admin()
    .post("/media")
    .attach("file", png, `image-${String(width)}.png`);
  expect(response.status).toBe(201);
  return jsonBody<{ url: string }>(response).url;
}

async function category(
  slug: string,
  template: {
    requiredAxes: string[];
    requiresComposition: boolean;
    defaultParcel: {
      lengthMm: number;
      widthMm: number;
      heightMm: number;
      weightGrams: number;
    } | null;
  },
): Promise<string> {
  const response = await admin()
    .post("/folie-shop/admin/categories")
    .set(INTENT_KEY, freshIntent())
    .send({ name: { fr: slug }, parentId: null, slug, template })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

const TEXTILE = {
  requiredAxes: ["size", "colour"],
  requiresComposition: true,
  defaultParcel: { lengthMm: 300, widthMm: 200, heightMm: 20, weightGrams: 180 },
};

/** Un t-shirt S / M en Noir et Vert, sa grille générée à 25 €, sans fiche ni image ni adresse. */
async function bareTee(): Promise<{ id: string; colourIds: string[] }> {
  const categoryId = await category("t-shirts", TEXTILE);
  const chart = await admin()
    .post("/folie-shop/admin/size-charts")
    .set(INTENT_KEY, freshIntent())
    .send({ name: { fr: "Adulte" }, sizes: ["S", "M"].map((code) => ({ code })) })
    .expect(201);
  const chartId = jsonBody<{ id: string }>(chart).id;
  const sizes = await ctx.prisma.folieShopSize.findMany({ where: { sizeChartId: chartId } });
  const colourIds: string[] = [];
  for (const [n, fr] of ["Noir", "Vert"].entries()) {
    const colour = await admin()
      .post("/folie-shop/admin/colours")
      .send({ name: { fr }, hex: `#00000${String(n)}` })
      .expect(201);
    colourIds.push(jsonBody<{ id: string }>(colour).id);
  }
  const product = await admin()
    .post(PRODUCTS)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: { fr: "T-shirt Folie" },
      categoryId,
      axes: { sizeChartId: chartId, colourIds, formats: [] },
    })
    .expect(201);
  const id = jsonBody<{ id: string }>(product).id;
  await admin()
    .post(`${PRODUCTS}/${id}/variants/generate`)
    .send({ sizeIds: sizes.map((size) => size.id), colourIds, formatIds: [], priceCents: 2500 })
    .expect(201);
  return { id, colourIds };
}

/** Le t-shirt, complété : composition, une image générale et une par couleur, son adresse. */
async function completeTee(slug = "t-shirt-folie"): Promise<{ id: string; colourIds: string[] }> {
  const tee = await bareTee();
  await admin()
    .patch(`${PRODUCTS}/${tee.id}/garment`)
    .send({
      composition: [{ fibre: "cotton", percent: 100 }],
      careInstructions: [],
      traceability: null,
    })
    .expect(204);
  await admin()
    .patch(`${PRODUCTS}/${tee.id}/gallery`)
    .send({ images: [await deposit(900)] })
    .expect(204);
  for (const [n, colourId] of tee.colourIds.entries()) {
    await admin()
      .patch(`${PRODUCTS}/${tee.id}/colours/${colourId}/media`)
      .send({ images: [await deposit(901 + n)] })
      .expect(204);
  }
  await admin().patch(`${PRODUCTS}/${tee.id}/slug`).send({ slug }).expect(204);
  return tee;
}

async function gaps(id: string): Promise<GapsView> {
  return jsonBody<GapsView>(await admin().get(`${PRODUCTS}/${id}/publication-gaps`).expect(200));
}

async function status(id: string): Promise<string> {
  const product = await admin().get(`${PRODUCTS}/${id}`).expect(200);
  return jsonBody<{ status: string }>(product).status;
}

describe("Folie Shop — publier", () => {
  it("met en ligne un t-shirt complet ; il paraît dans l'onglet « en ligne » et au journal", async () => {
    const { id } = await completeTee();
    expect((await gaps(id)).gaps).toEqual([]);

    await admin().post(`${PRODUCTS}/${id}/publish`).expect(204);
    await admin().post(`${PRODUCTS}/${id}/publish`).expect(204);

    expect(await status(id)).toBe("published");
    const online = await admin().get(PRODUCTS).query({ status: "published" }).expect(200);
    expect(jsonBody<readonly { id: string }[]>(online).map((product) => product.id)).toEqual([id]);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_shop_product.published", subjectId: id },
    });
    expect(facts).toHaveLength(1);
    expect(facts[0]?.payload).toMatchObject({
      slug: "t-shirt-folie",
      category: "t-shirts",
      count: 4,
    });
  });

  it("met en ligne un mug : une déclinaison, son prix, son colis, une image, son adresse", async () => {
    const categoryId = await category("goodies", {
      requiredAxes: [],
      requiresComposition: false,
      defaultParcel: null,
    });
    const created = await admin()
      .post(PRODUCTS)
      .set(INTENT_KEY, freshIntent())
      .send({ name: { fr: "Mug Folie" }, categoryId, slug: "mug-folie" })
      .expect(201);
    const id = jsonBody<{ id: string }>(created).id;
    const variant = await ctx.prisma.folieShopVariant.findFirstOrThrow({
      where: { productId: id },
    });
    await admin()
      .patch(`${PRODUCTS}/${id}/variants/${variant.id}/price`)
      .send({ priceCents: 1200 })
      .expect(204);
    await admin()
      .patch(`${PRODUCTS}/${id}/variants/${variant.id}/package`)
      .send({ parcel: { lengthMm: 120, widthMm: 120, heightMm: 110, weightGrams: 400 } })
      .expect(204);
    await admin()
      .patch(`${PRODUCTS}/${id}/gallery`)
      .send({ images: [await deposit(910)] })
      .expect(204);

    await admin().post(`${PRODUCTS}/${id}/publish`).expect(204);

    expect(await status(id)).toBe("published");
  });

  it("refuse en 409 un produit incomplet, chaque manque nommé ; la liste se relit en données", async () => {
    const { id } = await bareTee();

    const refusal = await admin().post(`${PRODUCTS}/${id}/publish`).expect(409);

    const body = jsonBody<{ code: string; message: string; gapCount: number }>(refusal);
    expect(body.code).toBe("folie_shop.product.not_publishable");
    expect(body.gapCount).toBe(4);
    expect(body.message).toContain("exige une composition");
    expect(body.message).toContain("couleurs en vente sans image (Noir, Vert)");
    expect(body.message).toContain("aucune adresse de page");
    const view = await gaps(id);
    expect(view.status).toBe("draft");
    expect(view.gaps.map((gap) => gap.kind)).toEqual([
      "composition_missing",
      "no_image",
      "colours_without_image",
      "slug_missing",
    ]);
    expect(view.gaps[2]?.colours?.map((colour) => colour.name)).toEqual(["Noir", "Vert"]);
    expect(await status(id)).toBe("draft");
  });
});

describe("Folie Shop — un produit en ligne", () => {
  it("ne s'archive pas (409) ; dépublié, il s'archive ; restauré, il revient en brouillon", async () => {
    const { id } = await completeTee();
    await admin().post(`${PRODUCTS}/${id}/publish`).expect(204);

    const refusal = await admin().post(`${PRODUCTS}/${id}/archive`).expect(409);
    expect(jsonBody<{ message: string }>(refusal).message).toContain("dépubliez-le d'abord");

    await admin().post(`${PRODUCTS}/${id}/unpublish`).expect(204);
    await admin().post(`${PRODUCTS}/${id}/unpublish`).expect(409);
    await admin().post(`${PRODUCTS}/${id}/archive`).expect(204);
    await admin().post(`${PRODUCTS}/${id}/restore`).expect(204);
    expect(await status(id)).toBe("draft");
  });

  it("refuse le geste qui le laisserait incomplet, accepte celui qui ne casse rien", async () => {
    const { id, colourIds } = await completeTee();
    await admin().post(`${PRODUCTS}/${id}/publish`).expect(204);

    await admin()
      .patch(`${PRODUCTS}/${id}/colours/${colourIds[1] ?? ""}/media`)
      .send({ images: [] })
      .expect(409);
    await admin()
      .patch(`${PRODUCTS}/${id}/garment`)
      .send({ composition: null, careInstructions: [], traceability: null })
      .expect(409);
    await admin()
      .patch(`${PRODUCTS}/${id}/name`)
      .send({ name: { fr: "T-shirt Folie Noir" } })
      .expect(204);

    expect(await status(id)).toBe("published");
    expect((await gaps(id)).gaps).toEqual([]);
  });

  it("change d'adresse ; l'ancienne se résout en redirection, l'inconnue en rien", async () => {
    const { id } = await completeTee();
    const resolver = ctx.app.get(ProductSlugResolver);
    expect(await resolver.resolve("t-shirt-folie")).toBeNull();
    await admin().post(`${PRODUCTS}/${id}/publish`).expect(204);

    await admin().patch(`${PRODUCTS}/${id}/slug`).send({ slug: "t-shirt-folie-noir" }).expect(204);

    expect(await resolver.resolve("t-shirt-folie")).toEqual({
      kind: "redirect",
      productId: id,
      to: "t-shirt-folie-noir",
    });
    expect(await resolver.resolve("t-shirt-folie-noir")).toEqual({
      kind: "current",
      productId: id,
    });
    expect(await resolver.resolve("inconnue")).toBeNull();
    await admin().post(`${PRODUCTS}/${id}/unpublish`).expect(204);
    expect(await resolver.resolve("t-shirt-folie-noir")).toBeNull();
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: id, type: { in: ["folie_shop_product.slug_changed"] } },
      orderBy: { occurredAt: "asc" },
    });
    expect(facts.map((fact) => fact.payload)).toEqual([
      expect.objectContaining({ from: null, to: "t-shirt-folie" }),
      expect.objectContaining({ from: "t-shirt-folie", to: "t-shirt-folie-noir" }),
    ]);
  });

  it("la base refuse un produit en ligne sans adresse", async () => {
    const { id } = await completeTee();
    await admin().post(`${PRODUCTS}/${id}/publish`).expect(204);

    await expect(
      ctx.prisma.folieShopProduct.update({ where: { id }, data: { slug: null } }),
    ).rejects.toThrow(/product_published_has_slug/u);
  });
});

describe("Folie Shop — une adresse n'est jamais reprise", () => {
  it("refuse l'ancienne adresse d'un autre produit (409)", async () => {
    const first = await completeTee("t-shirt-folie");
    await admin().patch(`${PRODUCTS}/${first.id}/slug`).send({ slug: "t-shirt-v2" }).expect(204);
    const mug = await admin()
      .post(PRODUCTS)
      .set(INTENT_KEY, freshIntent())
      .send({
        name: { fr: "Mug" },
        categoryId: (await ctx.prisma.folieShopCategory.findFirstOrThrow()).id,
      })
      .expect(201);

    const refusal = await admin()
      .patch(`${PRODUCTS}/${jsonBody<{ id: string }>(mug).id}/slug`)
      .send({ slug: "t-shirt-folie" })
      .expect(409);
    expect(jsonBody<{ message: string }>(refusal).message).toContain("ancienne adresse du produit");
  });

  it("deux saisies simultanées sur la même adresse : une seule l'obtient", async () => {
    const categoryId = await category("goodies", {
      requiredAxes: [],
      requiresComposition: false,
      defaultParcel: null,
    });
    const ids: string[] = [];
    for (const name of ["Mug", "Tote"]) {
      const created = await admin()
        .post(PRODUCTS)
        .set(INTENT_KEY, freshIntent())
        .send({ name: { fr: name }, categoryId })
        .expect(201);
      ids.push(jsonBody<{ id: string }>(created).id);
    }

    const responses = await Promise.all(
      ids.map((id) => admin().patch(`${PRODUCTS}/${id}/slug`).send({ slug: "le-cadeau" })),
    );

    expect(responses.map((response) => response.status).sort()).toEqual([204, 409]);
    expect(await ctx.prisma.folieShopProductSlug.count({ where: { slug: "le-cadeau" } })).toBe(1);
    expect(await ctx.prisma.folieShopProduct.count({ where: { slug: "le-cadeau" } })).toBe(1);
  });
});

describe("Folie Shop — la publication, gardée", () => {
  it("refuse en 403 un membre sans le droit du catalogue Folie Shop", async () => {
    const { id } = await bareTee();
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-publication", "comptoir-seul");

    await counter.agent.post(`${PRODUCTS}/${id}/publish`).expect(403);
    await counter.agent.post(`${PRODUCTS}/${id}/unpublish`).expect(403);
    await counter.agent.patch(`${PRODUCTS}/${id}/slug`).send({ slug: "x" }).expect(403);
    await counter.agent
      .patch(`${PRODUCTS}/${id}/seo`)
      .send({ title: null, description: null })
      .expect(403);
    await counter.agent.get(`${PRODUCTS}/${id}/publication-gaps`).expect(403);
  });

  it("journalise le référencement et la sortie de la boutique", async () => {
    const { id } = await completeTee();
    await admin()
      .patch(`${PRODUCTS}/${id}/seo`)
      .send({ title: { fr: "T-shirt Folie, coton" }, description: null })
      .expect(204);
    await admin().post(`${PRODUCTS}/${id}/publish`).expect(204);
    await admin().post(`${PRODUCTS}/${id}/unpublish`).expect(204);

    const facts = await ctx.prisma.activityEvent.findMany({
      where: {
        subjectId: id,
        type: {
          in: [
            "folie_shop_product.seo_changed",
            "folie_shop_product.published",
            "folie_shop_product.unpublished",
          ],
        },
      },
      orderBy: { occurredAt: "asc" },
    });
    expect(facts.map((fact) => fact.type)).toEqual([
      "folie_shop_product.seo_changed",
      "folie_shop_product.published",
      "folie_shop_product.unpublished",
    ]);
    expect(facts[0]?.payload).toMatchObject({ seoTitle: "T-shirt Folie, coton" });
    const product = jsonBody<{ seo: { title: { fr: string } | null } }>(
      await admin().get(`${PRODUCTS}/${id}`).expect(200),
    );
    expect(product.seo.title).toEqual({ fr: "T-shirt Folie, coton" });
  });
});
