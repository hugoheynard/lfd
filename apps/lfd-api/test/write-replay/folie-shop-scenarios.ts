import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

/** Le catalogue de la Folie Shop : la déclaration d'une grille de tailles et d'une catégorie. */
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
};
