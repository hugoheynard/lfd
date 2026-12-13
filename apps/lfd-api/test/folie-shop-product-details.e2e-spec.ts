/**
 * E2E des **détails d'un produit de la Folie Shop** — colis, code-barres,
 * références — sous `/folie-shop/admin/products`
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.4, § 5.5, § 5.6, lot C4).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : le
 * colis effectif se lit sur la vraie catégorie ; l'unicité du code-barres
 * tient dans tout le catalogue quand deux saisies se croisent sur deux
 * produits (la clé unique dérivée `gtin_key`, pas le verrou d'un produit) ;
 * la suppression d'une déclinaison libère son code en base ; les CHECK
 * acceptent ce que le domaine écrit ; la route est gardée par
 * `folie_shop_catalogue` ; chaque geste laisse son fait au journal.
 */
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const PRODUCTS = "/folie-shop/admin/products";
const CATEGORY_PARCEL = { lengthMm: 200, widthMm: 200, heightMm: 100, weightGrams: 400 };
const OWN_PARCEL = { lengthMm: 300, widthMm: 250, heightMm: 20, weightGrams: 180 };
const EAN = "4006381333931";

/** Assez de saisies simultanées du même code pour qu'une course se produise sans clé unique. */
const CONCURRENT_BARCODES = 4;

interface ParcelView {
  readonly lengthMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly weightGrams: number;
}

interface VariantView {
  readonly id: string;
  readonly sku: string;
  readonly parcel: ParcelView | null;
  readonly effectiveParcel: (ParcelView & { readonly source: string }) | null;
  readonly gtin: string | null;
  readonly supplierReference: { readonly supplier: string; readonly reference: string } | null;
}

interface ProductView {
  readonly id: string;
  readonly defaultVariantId: string;
  readonly productionReference: {
    readonly reference: string;
    readonly workshop: string | null;
  } | null;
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

async function category(slug: string, defaultParcel: ParcelView | null): Promise<string> {
  const response = await admin()
    .post("/folie-shop/admin/categories")
    .set(INTENT_KEY, freshIntent())
    .send({
      name: { fr: slug },
      parentId: null,
      slug,
      template: { requiredAxes: [], requiresComposition: false, defaultParcel },
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function read(id: string): Promise<ProductView> {
  return jsonBody<ProductView>(await admin().get(`${PRODUCTS}/${id}`).expect(200));
}

/** Un produit sans axe : son identifiant et celui de sa déclinaison unique. */
async function mug(categoryId: string, fr: string): Promise<{ id: string; variantId: string }> {
  const response = await admin()
    .post(PRODUCTS)
    .set(INTENT_KEY, freshIntent())
    .send({ name: { fr }, categoryId })
    .expect(201);
  const id = jsonBody<{ id: string }>(response).id;
  return { id, variantId: (await read(id)).defaultVariantId };
}

/** Un produit avec un axe couleur et deux déclinaisons. */
async function twoColours(categoryId: string): Promise<{ id: string; variantIds: string[] }> {
  const colourIds: string[] = [];
  for (const [n, fr] of ["Noir", "Blanc"].entries()) {
    const colour = await admin()
      .post("/folie-shop/admin/colours")
      .send({ name: { fr }, hex: `#00000${String(n)}` })
      .expect(201);
    colourIds.push(jsonBody<{ id: string }>(colour).id);
  }
  const response = await admin()
    .post(PRODUCTS)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: { fr: "Tote bag" },
      categoryId,
      axes: { sizeChartId: null, colourIds, formats: [] },
    })
    .expect(201);
  const id = jsonBody<{ id: string }>(response).id;
  const generated = await admin()
    .post(`${PRODUCTS}/${id}/variants/generate`)
    .send({ sizeIds: [], colourIds, formatIds: [], priceCents: 1500 })
    .expect(201);
  return { id, variantIds: jsonBody<{ ids: string[] }>(generated).ids };
}

const barcode = (id: string, variantId: string, gtin: string | null) =>
  admin().patch(`${PRODUCTS}/${id}/variants/${variantId}/barcode`).send({ gtin });

describe("Folie Shop — le colis d'une déclinaison", () => {
  it("hérite du colis de la catégorie, puis en prend un à elle, puis le rend", async () => {
    const { id, variantId } = await mug(await category("mugs", CATEGORY_PARCEL), "Mug Folie");
    const path = `${PRODUCTS}/${id}/variants/${variantId}/package`;

    expect((await read(id)).variants[0]).toMatchObject({
      parcel: null,
      effectiveParcel: { ...CATEGORY_PARCEL, source: "category" },
    });
    await admin().patch(path).send({ parcel: OWN_PARCEL }).expect(204);
    expect((await read(id)).variants[0]).toMatchObject({
      parcel: OWN_PARCEL,
      effectiveParcel: { ...OWN_PARCEL, source: "variant" },
    });
    await admin()
      .patch(path)
      .send({ parcel: { ...OWN_PARCEL, heightMm: 0 } })
      .expect(400);
    await admin().patch(path).send({ parcel: null }).expect(204);
    expect((await read(id)).variants[0]?.effectiveParcel?.source).toBe("category");
  });

  it("sans colis de catégorie, une déclinaison sans le sien n'en a aucun", async () => {
    const { id } = await mug(await category("goodies", null), "Badge");

    expect((await read(id)).variants[0]?.effectiveParcel).toBeNull();
  });

  it("en lot : tout ou rien, un fait par déclinaison", async () => {
    const { id, variantIds } = await twoColours(await category("sacs", null));
    const other = await mug(await category("mugs", null), "Mug Folie");

    await admin()
      .patch(`${PRODUCTS}/${id}/variants/packages`)
      .send({ variantIds: [...variantIds, other.variantId], parcel: OWN_PARCEL })
      .expect(409);
    expect((await read(id)).variants.map((v) => v.parcel)).toEqual([null, null]);

    await admin()
      .patch(`${PRODUCTS}/${id}/variants/packages`)
      .send({ variantIds, parcel: OWN_PARCEL })
      .expect(204);
    expect((await read(id)).variants.map((v) => v.parcel)).toEqual([OWN_PARCEL, OWN_PARCEL]);
    expect(
      await ctx.prisma.activityEvent.count({
        where: { type: "folie_shop_variant.package_changed" },
      }),
    ).toBe(2);
  });
});

describe("Folie Shop — le code-barres", () => {
  it("pose un GTIN, refuse une clé fausse en 400, le même code sur un autre produit en 409", async () => {
    const categoryId = await category("mugs", null);
    const first = await mug(categoryId, "Mug Folie");
    const second = await mug(categoryId, "Mug Café");

    await barcode(first.id, first.variantId, EAN).expect(204);
    const wrongKey = await barcode(second.id, second.variantId, "4006381333932").expect(400);
    expect(JSON.stringify(wrongKey.body)).toContain("la clé de contrôle ne correspond pas");
    const taken = await barcode(second.id, second.variantId, `0${EAN}`).expect(409);
    expect(JSON.stringify(taken.body)).toContain("Mug Folie");
    await barcode(first.id, first.variantId, EAN).expect(204);

    expect((await read(first.id)).variants[0]?.gtin).toBe(EAN);
    expect((await read(second.id)).variants[0]?.gtin).toBeNull();
  });

  /** Régression attendue sans clé unique : deux produits verrouillés chacun gardaient le même code. */
  it("des saisies simultanées du même code sur plusieurs produits : un seul le garde", async () => {
    const categoryId = await category("mugs", null);
    const mugs = [];
    for (let n = 0; n < CONCURRENT_BARCODES; n += 1) {
      mugs.push(await mug(categoryId, `Mug ${String(n)}`));
    }

    const responses = await Promise.all(mugs.map((m) => barcode(m.id, m.variantId, EAN)));

    expect(responses.filter((r) => r.status === 204)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(CONCURRENT_BARCODES - 1);
    expect(await ctx.prisma.folieShopVariant.count({ where: { gtin: EAN } })).toBe(1);
  });

  it("la suppression d'une déclinaison libère son code ; un arrêt ne le libère pas", async () => {
    const { id, variantIds } = await twoColours(await category("sacs", null));
    const [kept = "", dropped = ""] = variantIds;
    await admin().patch(`${PRODUCTS}/${id}/default-variant`).send({ variantId: kept }).expect(204);
    await barcode(id, dropped, EAN).expect(204);
    await admin().post(`${PRODUCTS}/${id}/variants/${dropped}/discontinue`).expect(204);

    await barcode(id, kept, EAN).expect(409);
    await admin().post(`${PRODUCTS}/${id}/variants/${dropped}/delete`).expect(204);
    await barcode(id, kept, EAN).expect(204);

    const deleted = await ctx.prisma.folieShopVariant.findUniqueOrThrow({ where: { id: dropped } });
    expect(deleted).toMatchObject({ gtin: EAN, gtinKey: null });
  });
});

describe("Folie Shop — la suppression d'un produit, le colis de catégorie en base", () => {
  it("un GTIN est repris après la suppression du produit qui le portait", async () => {
    const categoryId = await category("mugs", null);
    const first = await mug(categoryId, "Mug Folie");
    const second = await mug(categoryId, "Mug Café");
    await barcode(first.id, first.variantId, EAN).expect(204);
    await barcode(second.id, second.variantId, EAN).expect(409);

    await admin().post(`${PRODUCTS}/${first.id}/archive`).expect(204);
    await barcode(second.id, second.variantId, EAN).expect(409);
    await admin().post(`${PRODUCTS}/${first.id}/delete`).expect(204);
    await barcode(second.id, second.variantId, EAN).expect(204);

    const deleted = await ctx.prisma.activityEvent.findFirst({
      where: { type: "folie_shop_product.deleted", subjectId: first.id },
    });
    const freed = await ctx.prisma.folieShopVariant.findUniqueOrThrow({
      where: { id: first.variantId },
    });
    expect(deleted?.payload).toMatchObject({ releasedSkus: [freed.sku] });
    expect(freed).toMatchObject({ status: "deleted", gtinKey: null, combinationKey: null });
  });

  /** Régression : un NULL rendait le CHECK du colis de catégorie NULL, donc satisfait. */
  it("la base refuse un colis de catégorie à moitié décrit", async () => {
    const categoryId = await category("mugs", CATEGORY_PARCEL);

    await expect(
      ctx.prisma
        .$executeRaw`UPDATE "folie_shop"."category" SET "parcel_length_mm" = NULL WHERE "id" = ${categoryId}`,
    ).rejects.toThrow(/category_default_parcel_complete/u);
  });
});

describe("Folie Shop — les références", () => {
  it("référence de modèle et référence fournisseur coexistent, s'effacent, refusent le vide", async () => {
    const { id, variantId } = await mug(await category("mugs", null), "Mug Folie");

    await admin()
      .patch(`${PRODUCTS}/${id}/production-reference`)
      .send({ productionReference: { reference: " MUG-01 ", workshop: "Atelier Nord" } })
      .expect(204);
    await admin()
      .patch(`${PRODUCTS}/${id}/variants/${variantId}/supplier-reference`)
      .send({ supplierReference: { supplier: "Céramiques du Sud", reference: "CS-330" } })
      .expect(204);
    await admin()
      .patch(`${PRODUCTS}/${id}/variants/${variantId}/supplier-reference`)
      .send({ supplierReference: { supplier: "  ", reference: "CS-330" } })
      .expect(400);

    const product = await read(id);
    expect(product.productionReference).toEqual({ reference: "MUG-01", workshop: "Atelier Nord" });
    expect(product.variants[0]?.supplierReference).toEqual({
      supplier: "Céramiques du Sud",
      reference: "CS-330",
    });

    await admin()
      .patch(`${PRODUCTS}/${id}/production-reference`)
      .send({ productionReference: null })
      .expect(204);
    expect((await read(id)).productionReference).toBeNull();
  });

  it("refuse tout geste sur un produit archivé (409) ; chaque geste au journal", async () => {
    const { id, variantId } = await mug(await category("mugs", null), "Mug Folie");
    await admin()
      .patch(`${PRODUCTS}/${id}/production-reference`)
      .send({ productionReference: { reference: "MUG-01" } })
      .expect(204);
    await barcode(id, variantId, EAN).expect(204);
    await admin().post(`${PRODUCTS}/${id}/archive`).expect(204);

    await barcode(id, variantId, null).expect(409);
    await admin()
      .patch(`${PRODUCTS}/${id}/production-reference`)
      .send({ productionReference: null })
      .expect(409);

    const facts = await ctx.prisma.activityEvent.findMany({
      where: {
        type: {
          in: [
            "folie_shop_product.production_reference_changed",
            "folie_shop_variant.barcode_changed",
          ],
        },
      },
      orderBy: { occurredAt: "asc" },
    });
    expect(facts.map((fact) => [fact.type, fact.payload])).toEqual([
      [
        "folie_shop_product.production_reference_changed",
        expect.objectContaining({ productionReference: "MUG-01", workshop: null }),
      ],
      ["folie_shop_variant.barcode_changed", expect.objectContaining({ from: null, to: EAN })],
    ]);
  });

  it("refuse en 403 un membre sans le droit du catalogue Folie Shop", async () => {
    const { id, variantId } = await mug(await category("mugs", null), "Mug Folie");
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-details", "comptoir-seul");
    const variant = `${PRODUCTS}/${id}/variants/${variantId}`;

    await counter.agent.patch(`${variant}/barcode`).send({ gtin: EAN }).expect(403);
    await counter.agent.patch(`${variant}/package`).send({ parcel: null }).expect(403);
    await counter.agent
      .patch(`${PRODUCTS}/${id}/variants/packages`)
      .send({ variantIds: [variantId], parcel: null })
      .expect(403);
    await counter.agent
      .patch(`${variant}/supplier-reference`)
      .send({ supplierReference: null })
      .expect(403);
    await counter.agent
      .patch(`${PRODUCTS}/${id}/production-reference`)
      .send({ productionReference: null })
      .expect(403);
  });
});
