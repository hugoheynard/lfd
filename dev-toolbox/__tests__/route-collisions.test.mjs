// node --test dev-toolbox/__tests__/route-collisions.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  collisions,
  controllersOf,
  expandItems,
  identifierLists,
  modulesOf,
  normalisePath,
  routerPrefixes,
} from "../gates/lib/route-table.mjs";

/**
 * Régression : deux `@Controller("admin/catalog")` avec un `@Get()` chacun ;
 * Nest servait le premier et taisait l'autre, sans aucun signal.
 */
test("deux contrôleurs sur la même méthode et le même chemin entrent en collision", () => {
  const routes = ["a.ts:3", "b.ts:9"].map((where) => ({
    method: "GET",
    path: normalisePath("", "admin/catalog", ""),
    where,
  }));
  assert.deepEqual(
    collisions(routes).map((found) => found.key),
    ["GET /admin/catalog"],
  );
});

test("un paramètre en vaut un autre ; une méthode différente ne collisionne pas", () => {
  assert.equal(normalisePath("/pim/", "products/:id/", ":variantId"), "/pim/products/:/:");
  const routes = [
    { method: "GET", path: normalisePath("orders/:id"), where: "a.ts:1" },
    { method: "GET", path: normalisePath("orders/:orderId"), where: "b.ts:1" },
    { method: "POST", path: normalisePath("orders/:id"), where: "c.ts:1" },
  ];
  assert.equal(collisions(routes).length, 1);
});

test("les décorateurs se lisent, commentaires et constantes du fichier compris", () => {
  const source = `
const NOTES = ":companyId/notes";
/** Cite \`@Controller("ailleurs")\` et \`@Get()\` : ce n'est pas une route. */
@Controller(["admin/companies"])
export class NotesController {
  @Get(NOTES) list() {}
  @Delete(\`\${NOTES}/:noteId\`) remove() {}
  @Post() create() {}
}`;
  const [controller, ...rest] = controllersOf(source);
  assert.equal(rest.length, 0);
  assert.equal(controller.className, "NotesController");
  assert.deepEqual(controller.paths, ["admin/companies"]);
  assert.deepEqual(
    controller.routes.map((route) => [route.method, route.paths]),
    [
      ["GET", [":companyId/notes"]],
      ["DELETE", [":companyId/notes/:noteId"]],
      ["POST", [""]],
    ],
  );
});

test("un argument qu'elle ne résout pas est rapporté, pas ignoré", () => {
  const [controller] = controllersOf(`
import { ROUTE } from "./routes.js";
@Controller(ROUTE)
export class X { @Get(otherFile()) a() {} }`);
  assert.equal(controller.paths, null);
  assert.equal(controller.routes[0].paths, null);
});

test("les contrôleurs d'un module, étalements résolus", () => {
  const lists = identifierLists("export const DOORSTEP_CONTROLLERS: readonly Type[] = [A, B];");
  const [module] = modulesOf(`
@Module({ imports: [X], controllers: [C, ...DOORSTEP_CONTROLLERS] })
export class DeliveryModule {}`);
  assert.equal(module.className, "DeliveryModule");
  assert.deepEqual(expandItems(module.controllers, lists), ["C", "A", "B"]);
  assert.equal(expandItems(["...UNKNOWN"], lists), null);
});

test("les préfixes de RouterModule suivent l'arbre, module nu compris", () => {
  const prefixes = routerPrefixes(`
RouterModule.register([
  {
    path: "pim",
    children: [
      CatalogueModule, // un module nu prend le chemin du parent
      { path: "channels", children: [{ path: "b2b", module: B2bPlatformModule }] },
    ],
  },
  { path: "folie-shop", children: [] },
])`);
  assert.deepEqual(prefixes, [
    { module: "CatalogueModule", prefix: "/pim" },
    { module: "B2bPlatformModule", prefix: "/pim/channels/b2b" },
  ]);
});

test("un arbre de RouterModule illisible rend null", () => {
  assert.equal(routerPrefixes("RouterModule.register(ROUTES)"), null);
});
