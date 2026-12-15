import { jsonBody } from "../e2e-harness.js";
import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

/**
 * Le catalogue de la Folie Shop : la déclaration d'une grille de tailles, d'une catégorie, d'une
 * collection, et le brouillon d'un produit. Le stock : l'ouverture d'un emplacement, d'une quarantaine.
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
};
