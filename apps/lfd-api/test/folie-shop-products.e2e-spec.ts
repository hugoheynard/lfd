/**
 * E2E des **produits de la Folie Shop** et de leurs déclinaisons, sous
 * `/folie-shop/admin/products` (`documentation/folie-shop/plan-catalogue.md`,
 * § 5.4, § 5.7, § 5.10, lot C4).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : la
 * grille générée traverse les vraies clés étrangères (taille, couleur, format
 * du même produit) ; l'unicité d'une combinaison tient quand deux générations
 * se croisent (verrou de ligne, puis clé unique dérivée) ; l'historique des
 * prix s'écrit dans la transaction du prix ; une catégorie occupée refuse
 * l'archivage ; la route est gardée par `folie_shop_catalogue` ; chaque geste
 * laisse son fait au journal.
 */
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const PRODUCTS = "/folie-shop/admin/products";
const SIZES = ["XS", "S", "M", "L", "XL"] as const;
const COLOURS = ["Noir", "Blanc", "Vert", "Rouge", "Bleu", "Ecru"] as const;

/** Assez de générations simultanées pour qu'une course se produise sans verrou. */
const CONCURRENT_GENERATIONS = 6;

interface VariantView {
  readonly id: string;
  readonly sku: string;
  readonly sizeId: string | null;
  readonly colourId: string | null;
  readonly priceCents: number | null;
  readonly status: string;
}

interface ProductView {
  readonly id: string;
  readonly code: string;
  readonly defaultVariantId: string | null;
  readonly variants: readonly VariantView[];
}

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const admin = () => ctx.asSub(E2E_STAFF_SUB);

async function category(slug: string): Promise<string> {
  const response = await admin()
    .post("/folie-shop/admin/categories")
    .set(INTENT_KEY, freshIntent())
    .send({
      name: { fr: slug },
      parentId: null,
      slug,
      template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

/** La grille adulte et les six couleurs : leurs identifiants, dans l'ordre. */
async function reference(): Promise<{
  sizeChartId: string;
  sizeIds: string[];
  colourIds: string[];
}> {
  const chart = await admin()
    .post("/folie-shop/admin/size-charts")
    .set(INTENT_KEY, freshIntent())
    .send({ name: { fr: "Adulte" }, sizes: SIZES.map((code) => ({ code })) })
    .expect(201);
  const sizeChartId = jsonBody<{ id: string }>(chart).id;
  const sizes = await ctx.prisma.folieShopSize.findMany({
    where: { sizeChartId },
    orderBy: { position: "asc" },
  });
  const colourIds: string[] = [];
  for (const [n, fr] of COLOURS.entries()) {
    const hex = `#00000${String(n)}`;
    const colour = await admin()
      .post("/folie-shop/admin/colours")
      .send({ name: { fr }, hex })
      .expect(201);
    colourIds.push(jsonBody<{ id: string }>(colour).id);
  }
  return { sizeChartId, sizeIds: sizes.map((size) => size.id), colourIds };
}

async function draft(categoryId: string, fr: string): Promise<string> {
  const response = await admin()
    .post(PRODUCTS)
    .set(INTENT_KEY, freshIntent())
    .send({ name: { fr }, categoryId })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function read(id: string): Promise<ProductView> {
  return jsonBody<ProductView>(await admin().get(`${PRODUCTS}/${id}`).expect(200));
}

/** Un t-shirt né avec ses axes, tailles et couleurs : sans déclinaison avant la génération. */
async function tShirt() {
  const ref = await reference();
  const response = await admin()
    .post(PRODUCTS)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: { fr: "T-shirt Folie" },
      categoryId: await category("t-shirts"),
      axes: { sizeChartId: ref.sizeChartId, colourIds: ref.colourIds, formats: [] },
    })
    .expect(201);
  return { id: jsonBody<{ id: string }>(response).id, ...ref };
}

describe("Folie Shop — la grille en un geste", () => {
  it("génère un t-shirt 5 × 6 en un geste, et rejoué n'en crée aucune de plus", async () => {
    const { id, sizeIds, colourIds } = await tShirt();
    const body = { sizeIds, colourIds, formatIds: [], priceCents: 2500 };

    const first = await admin().post(`${PRODUCTS}/${id}/variants/generate`).send(body).expect(201);
    const replay = await admin().post(`${PRODUCTS}/${id}/variants/generate`).send(body).expect(201);

    expect(jsonBody<{ ids: string[] }>(first).ids).toHaveLength(30);
    expect(jsonBody<{ ids: string[] }>(replay).ids).toEqual([]);
    const product = await read(id);
    expect(product.variants).toHaveLength(30);
    expect(new Set(product.variants.map((v) => v.sku)).size).toBe(30);
    expect(product.defaultVariantId).toBe(jsonBody<{ ids: string[] }>(first).ids[0]);
    const added = await ctx.prisma.activityEvent.findFirst({
      where: { type: "folie_shop_variant.added", subjectId: product.defaultVariantId ?? "" },
    });
    expect(added?.payload).toMatchObject({ sizeCode: "XS", colour: "Noir", format: null });
    expect(await ctx.prisma.folieShopVariantPriceChange.count()).toBe(30);
  });

  /** Régression attendue sans verrou : deux générations croisées doublaient une combinaison. */
  it("des générations simultanées de la même grille : chaque combinaison une seule fois", async () => {
    const { id, sizeIds, colourIds } = await tShirt();
    const body = {
      sizeIds: sizeIds.slice(0, 2),
      colourIds: colourIds.slice(0, 2),
      formatIds: [],
      priceCents: 2500,
    };

    const responses = await Promise.all(
      Array.from({ length: CONCURRENT_GENERATIONS }, () =>
        admin().post(`${PRODUCTS}/${id}/variants/generate`).send(body),
      ),
    );

    expect(responses.map((r) => r.status)).toEqual(responses.map(() => 201));
    const created = responses.flatMap((r) => jsonBody<{ ids: string[] }>(r).ids);
    expect(created).toHaveLength(4);
    expect((await read(id)).variants).toHaveLength(4);
  });

  it("ajoute une déclinaison, refuse la même combinaison en 409, une taille hors grille en 409", async () => {
    const { id, sizeIds, colourIds } = await tShirt();
    const body = { sizeId: sizeIds[2], colourId: colourIds[0], formatId: null, priceCents: null };

    await admin().post(`${PRODUCTS}/${id}/variants`).send(body).expect(201);
    await admin().post(`${PRODUCTS}/${id}/variants`).send(body).expect(409);
    await admin()
      .post(`${PRODUCTS}/${id}/variants`)
      .send({ ...body, sizeId: "inconnue" })
      .expect(409);
    await admin()
      .post(`${PRODUCTS}/${id}/variants`)
      .send({ ...body, sizeId: sizeIds[0], priceCents: -1 })
      .expect(400);
  });
});

describe("Folie Shop — un produit sans axe, ses prix", () => {
  it("un mug sans axe naît avec une déclinaison par défaut, sans prix", async () => {
    const id = await draft(await category("mugs"), "Mug Folie");

    const mug = await read(id);

    expect(mug.variants).toEqual([
      expect.objectContaining({
        id: mug.defaultVariantId,
        sizeId: null,
        colourId: null,
        priceCents: null,
      }),
    ]);
    expect(mug.variants[0]?.sku).toBe(`${mug.code}-01`);
  });

  it("un prix en lot inscrit l'historique, du plus récent au plus ancien", async () => {
    const { id, sizeIds, colourIds } = await tShirt();
    const generated = await admin()
      .post(`${PRODUCTS}/${id}/variants/generate`)
      .send({
        sizeIds: sizeIds.slice(0, 1),
        colourIds: colourIds.slice(0, 2),
        formatIds: [],
        priceCents: 2500,
      })
      .expect(201);
    const ids = jsonBody<{ ids: string[] }>(generated).ids;

    await admin()
      .patch(`${PRODUCTS}/${id}/variants/prices`)
      .send({ variantIds: ids, priceCents: 2900 })
      .expect(204);
    await admin()
      .patch(`${PRODUCTS}/${id}/variants/prices`)
      .send({ variantIds: ids, priceCents: 2900 })
      .expect(204);

    const history = await admin()
      .get(`${PRODUCTS}/${id}/variants/${ids[0] ?? ""}/price-history`)
      .expect(200);
    expect(jsonBody<{ fromCents: number | null; toCents: number }[]>(history)).toEqual([
      expect.objectContaining({ fromCents: 2500, toCents: 2900 }),
      expect.objectContaining({ fromCents: null, toCents: 2500 }),
    ]);
    const other = await draft(await category("autre"), "Autre");
    await admin()
      .patch(`${PRODUCTS}/${other}/variants/prices`)
      .send({ variantIds: ids, priceCents: 1 })
      .expect(409);
  });
});

describe("Folie Shop — la catégorie occupée, le cycle de vie, le journal", () => {
  it("refuse en 409 d'archiver une catégorie où un produit vit ; archivé, il la libère", async () => {
    const categoryId = await category("mugs");
    const id = await draft(categoryId, "Mug Folie");

    const refused = await admin()
      .post(`/folie-shop/admin/categories/${categoryId}/archive`)
      .expect(409);
    expect(JSON.stringify(refused.body)).toContain("1 produit(s) non archivé(s)");

    await admin().post(`${PRODUCTS}/${id}/archive`).expect(204);
    await admin().post(`/folie-shop/admin/categories/${categoryId}/archive`).expect(204);
    await admin().post(`${PRODUCTS}/${id}/restore`).expect(409);
  });

  it("archiver, restaurer, supprimer depuis l'archive ; chaque geste au journal", async () => {
    const id = await draft(await category("mugs"), "Mug Folie");

    await admin().post(`${PRODUCTS}/${id}/delete`).expect(409);
    await admin().post(`${PRODUCTS}/${id}/archive`).expect(204);
    await admin()
      .patch(`${PRODUCTS}/${id}/name`)
      .send({ name: { fr: "Autre" } })
      .expect(409);
    await admin().post(`${PRODUCTS}/${id}/restore`).expect(204);
    await admin().post(`${PRODUCTS}/${id}/archive`).expect(204);
    await admin().post(`${PRODUCTS}/${id}/delete`).expect(204);
    await admin().get(`${PRODUCTS}/${id}`).expect(404);

    const rows = await ctx.prisma.activityEvent.findMany({
      where: { type: { startsWith: "folie_shop_product." } },
      orderBy: { occurredAt: "asc" },
    });
    expect(rows.map((row) => row.type)).toEqual([
      "folie_shop_product.drafted",
      "folie_shop_product.archived",
      "folie_shop_product.restored",
      "folie_shop_product.archived",
      "folie_shop_product.deleted",
    ]);
    expect(
      await ctx.prisma.activityEvent.count({ where: { type: "folie_shop_variant.added" } }),
    ).toBe(1);
  });

  it("refuse en 403 un membre sans le droit du catalogue Folie Shop", async () => {
    const id = await draft(await category("mugs"), "Mug Folie");
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-produits", "comptoir-seul");

    await counter.agent.get(PRODUCTS).expect(403);
    await counter.agent.get(`${PRODUCTS}/${id}`).expect(403);
    await counter.agent.post(`${PRODUCTS}/${id}/archive`).expect(403);
    await counter.agent
      .post(PRODUCTS)
      .set(INTENT_KEY, freshIntent())
      .send({ name: { fr: "X" }, categoryId: "c" })
      .expect(403);
  });
});
