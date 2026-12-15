import { jsonBody, type E2eContext } from "../e2e-harness.js";
import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

const SUPPLIERS = "/folie-shop/admin/purchasing/suppliers";
const ORDERS = "/folie-shop/admin/purchasing/orders";

const SUPPLIER_BODY = {
  name: "Atelier Ningbo",
  countryCode: "CN",
  contact: null,
  currencyCode: "USD",
  manufacturingLeadDays: 30,
  transitLeadDays: 40,
};

/** Un fournisseur déclaré par la vraie route ; son identifiant. */
async function seededSupplier(ctx: E2eContext): Promise<string> {
  const created = await ctx
    .asSub(STAFF)
    .post(SUPPLIERS)
    .set(INTENT_KEY, freshIntent())
    .send(SUPPLIER_BODY)
    .expect(201);
  return jsonBody<{ id: string }>(created).id;
}

/** Une déclinaison d'un mug en brouillon, par les vraies routes du catalogue ; son SKU. */
async function seededSku(ctx: E2eContext): Promise<string> {
  const category = await ctx
    .asSub(STAFF)
    .post("/folie-shop/admin/categories")
    .set(INTENT_KEY, freshIntent())
    .send({
      name: { fr: "Mugs" },
      parentId: null,
      slug: "mugs",
      template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
    })
    .expect(201);
  const product = await ctx
    .asSub(STAFF)
    .post("/folie-shop/admin/products")
    .set(INTENT_KEY, freshIntent())
    .send({ name: { fr: "Mug Folie" }, categoryId: jsonBody<{ id: string }>(category).id })
    .expect(201);
  const read = await ctx
    .asSub(STAFF)
    .get(`/folie-shop/admin/products/${jsonBody<{ id: string }>(product).id}`)
    .expect(200);
  return jsonBody<{ variants: readonly { sku: string }[] }>(read).variants[0]?.sku ?? "";
}

/** Un brouillon de commande vers un entrepôt neuf ; son identifiant. */
async function seededOrder(ctx: E2eContext): Promise<string> {
  const warehouse = await ctx
    .asSub(STAFF)
    .post("/folie-shop/admin/stock/locations")
    .set(INTENT_KEY, freshIntent())
    .send({ kind: "warehouse", name: "Entrepôt de Lyon" })
    .expect(201);
  const created = await ctx
    .asSub(STAFF)
    .post(ORDERS)
    .set(INTENT_KEY, freshIntent())
    .send({
      supplierId: await seededSupplier(ctx),
      destinationLocationId: jsonBody<{ id: string }>(warehouse).id,
      estimatedArrivalOn: null,
      supplierReference: null,
    })
    .expect(201);
  return jsonBody<{ id: string }>(created).id;
}

const PURCHASING_SCENARIOS: ScenarioSet = {
  [routeKey("folie-shop/purchasing/supplier/http/admin-suppliers.controller.ts", "declare")]: () =>
    Promise.resolve({ sub: STAFF, path: SUPPLIERS, body: SUPPLIER_BODY }),
  [routeKey(
    "folie-shop/purchasing/supplier-pack/http/admin-supplier-packs.controller.ts",
    "declare",
  )]: async ({ ctx }) => ({
    sub: STAFF,
    path: "/folie-shop/admin/purchasing/supplier-packs",
    body: {
      supplierId: await seededSupplier(ctx),
      reference: "UNI-MUG-12",
      barcode: null,
      lines: [{ sku: await seededSku(ctx), pieces: 12 }],
    },
  }),
  [routeKey(
    "folie-shop/purchasing/purchase-order/http/admin-purchase-orders.controller.ts",
    "draft",
  )]: async ({ ctx }) => {
    const warehouse = await ctx
      .asSub(STAFF)
      .post("/folie-shop/admin/stock/locations")
      .set(INTENT_KEY, freshIntent())
      .send({ kind: "warehouse", name: "Entrepôt de Lyon" })
      .expect(201);
    return {
      sub: STAFF,
      path: ORDERS,
      body: {
        supplierId: await seededSupplier(ctx),
        destinationLocationId: jsonBody<{ id: string }>(warehouse).id,
        estimatedArrivalOn: null,
        supplierReference: null,
      },
    };
  },
  [routeKey(
    "folie-shop/purchasing/purchase-order/http/admin-purchase-orders.controller.ts",
    "addPieceLine",
  )]: async ({ ctx }) => {
    const sku = await seededSku(ctx);
    return {
      sub: STAFF,
      path: `${ORDERS}/${await seededOrder(ctx)}/lines/pieces`,
      body: { sku, pieces: 10 },
    };
  },
  [routeKey(
    "folie-shop/purchasing/purchase-order/http/admin-purchase-orders.controller.ts",
    "addPackLine",
  )]: async ({ ctx }) => {
    const sku = await seededSku(ctx);
    const orderId = await seededOrder(ctx);
    const order = await ctx.asSub(STAFF).get(`${ORDERS}/${orderId}`).expect(200);
    const pack = await ctx
      .asSub(STAFF)
      .post("/folie-shop/admin/purchasing/supplier-packs")
      .set(INTENT_KEY, freshIntent())
      .send({
        supplierId: jsonBody<{ supplierId: string }>(order).supplierId,
        reference: "UNI-MUG-12",
        barcode: null,
        lines: [{ sku, pieces: 12 }],
      })
      .expect(201);
    return {
      sub: STAFF,
      path: `${ORDERS}/${orderId}/lines/packs`,
      body: { packId: jsonBody<{ id: string }>(pack).id, packCount: 2 },
    };
  },
};

/**
 * Le catalogue de la Folie Shop : la déclaration d'une grille de tailles, d'une catégorie, d'une
 * collection, et le brouillon d'un produit. Le stock : l'ouverture d'un emplacement, d'une quarantaine.
 * Les achats : la déclaration d'un fournisseur, d'un carton, le brouillon d'une commande et ses
 * deux ajouts de ligne.
 */
export const FOLIE_SHOP_SCENARIOS: ScenarioSet = {
  [routeKey(
    "folie-shop/catalogue/reference/size-chart/http/admin-size-charts.controller.ts",
    "declare",
  )]: () =>
    Promise.resolve({
      sub: STAFF,
      path: "/folie-shop/admin/size-charts",
      body: { name: { fr: "Adulte" }, sizes: [{ code: "S" }, { code: "M" }] },
    }),
  [routeKey("folie-shop/catalogue/category/http/admin-categories.controller.ts", "declare")]: () =>
    Promise.resolve({
      sub: STAFF,
      path: "/folie-shop/admin/categories",
      body: {
        name: { fr: "Textile" },
        parentId: null,
        slug: "textile",
        template: { requiredAxes: ["size"], requiresComposition: true, defaultParcel: null },
      },
    }),
  [routeKey("folie-shop/catalogue/collection/http/admin-collections.controller.ts", "declare")]:
    () =>
      Promise.resolve({
        sub: STAFF,
        path: "/folie-shop/admin/collections",
        body: { name: { fr: "Nouveautés" }, slug: "nouveautes" },
      }),
  [routeKey("folie-shop/catalogue/product/http/admin-products.controller.ts", "draft")]: async ({
    ctx,
  }) => {
    const created = await ctx
      .asSub(STAFF)
      .post("/folie-shop/admin/categories")
      .set(INTENT_KEY, freshIntent())
      .send({
        name: { fr: "Mugs" },
        parentId: null,
        slug: "mugs",
        template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
      })
      .expect(201);
    return {
      sub: STAFF,
      path: "/folie-shop/admin/products",
      body: { name: { fr: "Mug Folie" }, categoryId: jsonBody<{ id: string }>(created).id },
    };
  },
  [routeKey("folie-shop/stock/location/http/admin-stock-locations.controller.ts", "openPhysical")]:
    () =>
      Promise.resolve({
        sub: STAFF,
        path: "/folie-shop/admin/stock/locations",
        body: { kind: "warehouse", name: "Entrepôt de Lyon" },
      }),
  [routeKey(
    "folie-shop/stock/location/http/admin-stock-locations.controller.ts",
    "openQuarantine",
  )]: async ({ ctx }) => {
    const created = await ctx
      .asSub(STAFF)
      .post("/folie-shop/admin/stock/locations")
      .set(INTENT_KEY, freshIntent())
      .send({ kind: "warehouse", name: "Entrepôt de Lyon" })
      .expect(201);
    return {
      sub: STAFF,
      path: "/folie-shop/admin/stock/locations/quarantine",
      body: { name: "Quarantaine", hostId: jsonBody<{ id: string }>(created).id },
    };
  },
  ...PURCHASING_SCENARIOS,
};
