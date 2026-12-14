/**
 * E2E des **lectures d'ouverture des écrans** de la Folie Shop
 * (`documentation/folie-shop/plan-catalogue.md`, § 8.0) : les vocabulaires en
 * une réponse, et la fiche d'un produit qui porte le nom de sa catégorie, ses
 * manques et le prix le plus bas des 30 jours de chaque déclinaison.
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : les
 * vraies listes filtrent l'archivé en base ; le nom de catégorie se lit dans
 * la même requête que le produit ; l'historique écrit par le geste de prix
 * nourrit la fiche ; la route est gardée par `folie_shop_catalogue`.
 */
import type {
  FolieShopProductSummaryView,
  FolieShopProductView,
  FolieShopVocabulariesView,
} from "@lfd/backoffice-contracts";

import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ADMIN = "/folie-shop/admin";
const PRODUCTS = `${ADMIN}/products`;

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

async function category(slug: string, parentId: string | null = null): Promise<string> {
  const response = await admin()
    .post(`${ADMIN}/categories`)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: { fr: slug },
      parentId,
      slug,
      template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function colour(fr: string, hex: string): Promise<string> {
  const response = await admin().post(`${ADMIN}/colours`).send({ name: { fr }, hex }).expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function draft(categoryId: string, fr: string): Promise<string> {
  const response = await admin()
    .post(PRODUCTS)
    .set(INTENT_KEY, freshIntent())
    .send({ name: { fr }, categoryId })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function read(id: string): Promise<FolieShopProductView> {
  return jsonBody<FolieShopProductView>(await admin().get(`${PRODUCTS}/${id}`).expect(200));
}

describe("Folie Shop — les vocabulaires de l'écran", () => {
  it("rend en une réponse les grilles, couleurs et l'arbre en service, et les listes textiles", async () => {
    await admin()
      .post(`${ADMIN}/size-charts`)
      .set(INTENT_KEY, freshIntent())
      .send({ name: { fr: "Adulte" }, sizes: [{ code: "S" }, { code: "M" }] })
      .expect(201);
    await colour("Noir", "#000000");
    const rust = await colour("Rouille", "#B7410E");
    await admin().post(`${ADMIN}/colours/${rust}/archive`).expect(204);
    const clothes = await category("vetements");
    await category("t-shirts", clothes);
    const old = await category("ancienne");
    await admin().post(`${ADMIN}/categories/${old}/archive`).expect(204);

    const view = jsonBody<FolieShopVocabulariesView>(
      await admin().get(`${ADMIN}/vocabularies`).expect(200),
    );

    expect(view.sizeCharts.map((chart) => chart.sizes.map((size) => size.code))).toEqual([
      ["S", "M"],
    ]);
    expect(view.colours.map((entry) => entry.name.fr)).toEqual(["Noir"]);
    expect(view.categories.map((node) => node.slug)).toEqual(["vetements"]);
    expect(view.categories[0]?.children.map((node) => node.slug)).toEqual(["t-shirts"]);
    expect(view.garment.fibres.length).toBeGreaterThan(0);
    // La route seule du vocabulaire textile reste servie, à l'identique.
    const garment = await admin().get(`${ADMIN}/garment-vocabulary`).expect(200);
    expect(jsonBody(garment)).toEqual(view.garment);
  });
});

describe("Folie Shop — la fiche du produit se lit en une fois", () => {
  it("porte le nom de sa catégorie, ses manques et le prix le plus bas des 30 jours", async () => {
    const categoryId = await category("mugs");
    const id = await draft(categoryId, "Mug Folie");
    const [single] = (await read(id)).variants;
    const variantId = single?.id ?? "";

    expect((await read(id)).variants[0]?.lowestPriceCents30d).toBeNull();

    for (const priceCents of [2500, 1900, 2200]) {
      await admin()
        .patch(`${PRODUCTS}/${id}/variants/${variantId}/price`)
        .set(INTENT_KEY, freshIntent())
        .send({ priceCents })
        .expect(204);
    }
    const product = await read(id);
    const gaps = jsonBody<{ gaps: FolieShopProductView["publicationGaps"] }>(
      await admin().get(`${PRODUCTS}/${id}/publication-gaps`).expect(200),
    );

    expect(product.categoryName.fr).toBe("mugs");
    expect(product.variants[0]?.priceCents).toBe(2200);
    expect(product.variants[0]?.lowestPriceCents30d).toBe(1900);
    expect(product.publicationGaps).toEqual(gaps.gaps);
    expect(product.publicationGaps.map((gap) => gap.kind)).toContain("slug_missing");

    const list = jsonBody<FolieShopProductSummaryView[]>(await admin().get(PRODUCTS).expect(200));
    expect(list.map((row) => row.categoryName.fr)).toEqual(["mugs"]);
  });

  it("refuse en 403 les vocabulaires à un membre sans le droit du catalogue Folie Shop", async () => {
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-vocabulaires", "comptoir-seul");

    await counter.agent.get(`${ADMIN}/vocabularies`).expect(403);
  });
});
