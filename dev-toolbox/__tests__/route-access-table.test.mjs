// node --test dev-toolbox/__tests__/route-access-table.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { accessKey, readTable, testReplacements, verdict } from "../gates/route-access-table.mjs";
import { flattenRoutes, moduleLoader } from "../gates/route-access-table-tree.mjs";

const SOURCES = {
  "app/app.routes.ts": `
import { permissionGuard, anyPermissionGuard } from './auth/permission.guard';
import { sectionRoutes } from './section/section.routes';
import { DEV } from './dev/dev-tools';
const PAIR = [permissionGuard('a:read'), permissionGuard('b:write')];
export const routes = [
  { path: '', pathMatch: 'full', redirectTo: 'liste' },
  { path: 'liste', canActivate: [permissionGuard('a:read')], loadComponent: () => import('./x') },
  { path: 'paire', canActivate: PAIR, loadComponent: () => import('./x') },
  { path: 'calcule', canActivate: [anyPermissionGuard(...perms())], loadComponent: () => import('./x') },
  ...sectionRoutes,
  { path: 'boutique', loadChildren: () => import('./shop/shop.routes').then((m) => m.shopRoutes) },
  ...DEV,
];`,
  "app/shop/shop.routes.ts": `
export const shopRoutes = [
  { path: 'articles', canActivate: [permissionGuard('s:read')], loadComponent: () => import('./a') },
];`,
  "app/section/section.routes.ts": `
export const sectionRoutes = [
  { path: 'section', canActivate: [anyPermissionGuard('a:read', 'c:read')], loadComponent: () => import('./s'),
    children: [{ path: 'vue', loadComponent: () => import('./v') }] },
];`,
  "app/dev/dev-tools.ts": "export const DEV = [];",
  "app/dev/dev-tools.dev.ts":
    "export const DEV = [{ path: 'dev', loadComponent: () => import('./d') }];",
};

const TABLE = `const SCREENS = {
  liste: 'a:read',
  paire: ['a:read', 'b:write'],
  calcule: 'x:read',
  section: { anyOf: ['a:read', 'c:read'] },
  'section/vue': null,
  'boutique/articles': 's:read',
  dev: OPEN,
};`;

function tree(sources = SOURCES, replacements = new Map()) {
  const load = moduleLoader((path) => {
    if (!(path in sources)) throw new Error(`absent : ${path}`);
    return sources[path];
  }, replacements);
  const module = load("app/app.routes.ts");
  return flattenRoutes(module.constants.get("routes"), module, load);
}

const DEV_BUILD = new Map([["app/dev/dev-tools.ts", "app/dev/dev-tools.dev.ts"]]);

test("passe : chaque écran est à la table, sous son droit exact", () => {
  const result = verdict(tree(SOURCES, DEV_BUILD), readTable(TABLE));
  assert.deepEqual(result.failures, []);
  assert.equal(result.screens, 7);
  assert.deepEqual(result.uncompared, ["calcule"]);
});

test("rejoue les remplacements de fichiers du build de test", () => {
  const angular = JSON.stringify({
    projects: {
      app: {
        architect: {
          build: {
            configurations: {
              development: { fileReplacements: [{ replace: "src/a.ts", with: "src/a.dev.ts" }] },
            },
          },
          test: { options: { buildTarget: "::development" } },
        },
      },
    },
  });
  const map = testReplacements(angular);
  assert.equal(
    map.get("apps/lfd-backoffice-frontend/src/a.ts"),
    "apps/lfd-backoffice-frontend/src/a.dev.ts",
  );
});

test("refuse : un écran absent de la table, à la ligne de son chemin", () => {
  const table = readTable(TABLE.replace("  liste: 'a:read',\n", ""));
  const { failures } = verdict(tree(SOURCES, DEV_BUILD), table);
  assert.equal(failures.length, 1);
  assert.equal(failures[0]?.file, "app/app.routes.ts");
  assert.equal(failures[0]?.line, 8);
  assert.match(failures[0]?.message ?? "", /« liste » absent de la table.*l'inscrire dans SCREENS/);
});

test("refuse : une entrée qui ne désigne plus aucun écran", () => {
  const { failures } = verdict(tree(), readTable(TABLE));
  assert.equal(failures.length, 1);
  assert.match(failures[0]?.message ?? "", /« dev » ne désigne plus aucun écran/);
});

test("refuse : un garde qui ne dit pas exactement le droit annoncé", () => {
  const table = readTable(TABLE.replace("paire: ['a:read', 'b:write']", "paire: 'a:read'"));
  const { failures } = verdict(tree(SOURCES, DEV_BUILD), table);
  assert.equal(failures.length, 1);
  assert.match(failures[0]?.message ?? "", /gardé par a:read \+ b:write, la table annonce a:read/);
});

test("refuse : un écran qui hérite sans ancêtre gardé", () => {
  const sources = {
    ...SOURCES,
    "app/section/section.routes.ts": SOURCES["app/section/section.routes.ts"].replace(
      "canActivate: [anyPermissionGuard('a:read', 'c:read')], ",
      "",
    ),
  };
  const table = readTable(
    TABLE.replace("section: { anyOf: ['a:read', 'c:read'] }", "section: OPEN"),
  );
  const { failures } = verdict(tree(sources, DEV_BUILD), table);
  assert.equal(failures.length, 1);
  assert.match(failures[0]?.message ?? "", /« section\/vue » hérite \(null\) mais aucun ancêtre/);
});

test("refuse : un chemin ou un tableau illisible sans exécuter le code", () => {
  const sources = {
    ...SOURCES,
    "app/app.routes.ts": SOURCES["app/app.routes.ts"].replace("path: 'liste'", "path: LISTE"),
  };
  const { failures } = verdict(tree(sources, DEV_BUILD), readTable(TABLE));
  assert.ok(failures.some((f) => /chemin illisible/.test(f.message)));
});

test("auto-contrôle : sans table lisible ni écrans, rien n'est compté", () => {
  assert.equal(readTable("const AUTRE = {};"), null);
  assert.equal(verdict([], new Map()).screens, 0);
  assert.equal(accessKey(null), null);
  assert.equal(accessKey({ anyOf: ["a", "b"] }), "a | b");
});

test("suit un loadChildren : ses écrans passent les mêmes contrôles", () => {
  const table = TABLE.replace("  'boutique/articles': 's:read',\n", "");
  const { failures } = verdict(tree(SOURCES, DEV_BUILD), readTable(table));
  assert.ok(failures.some((f) => f.message.includes("boutique/articles")));
});

test("refuse : un loadChildren d'une autre forme est illisible, pas ignoré", () => {
  const sources = {
    ...SOURCES,
    "app/app.routes.ts": SOURCES["app/app.routes.ts"].replace(
      ".then((m) => m.shopRoutes)",
      ".then(pick)",
    ),
  };
  const { failures } = verdict(tree(sources, DEV_BUILD), readTable(TABLE));
  assert.ok(failures.some((f) => /loadChildren illisible/.test(f.message)));
});
