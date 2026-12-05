// node --test dev-toolbox/__tests__/import-specifiers.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { judgeImport } from "../gates/context-boundaries.mjs";
import { importsOf as pimImportsOf } from "../gates/pim-subcontexts.mjs";
import { importsOf as productionImportsOf } from "../gates/lib/production-subcontexts-graph.mjs";
import { importsIn, resolveRelative } from "../gates/lib/import-specifiers.mjs";

const DYNAMIC_SOURCE = 'export async function load() {\n  return import("../../day/x.js");\n}\n';

test("lecture : statiques, export from, import type et import() dynamique, dans l'ordre", () => {
  const source = [
    'import { A } from "./a.js";',
    'import type { B } from "./b.js";',
    'export { C } from "./c.js";',
    'const d = await import("./d.js");',
    'const e = foo.import("./not-an-import.js");',
  ].join("\n");
  const found = importsIn(source);
  assert.deepEqual(
    found.map(({ specifier, typeOnly, dynamic }) => [specifier, typeOnly, dynamic]),
    [
      ["./a.js", false, false],
      ["./b.js", true, false],
      ["./c.js", false, false],
      ["./d.js", false, true],
    ],
  );
  assert.deepEqual(
    importsIn(source, { dynamic: false }).map(({ specifier }) => specifier),
    ["./a.js", "./b.js", "./c.js"],
  );
});

test("résolution : path.resolve depuis le fichier, sous la racine donnée", () => {
  const root = "apps/lfd-api/src/production";
  assert.equal(resolveRelative("plan/domain/a.ts", "../../day/x.js", { root }), "day/x.js");
  assert.equal(
    resolveRelative("plan/domain/a.ts", "../../../production/day/x.js", { root, extension: ".ts" }),
    "day/x.ts",
  );
  assert.equal(resolveRelative("plan/a.ts", "../../platform/p.js", { root }), null);
  assert.equal(resolveRelative("plan/a.ts", "@nestjs/common", { root }), null);
});

/** Régression : un `import()` dynamique vers un autre bloc passait context-boundaries sans être vu. */
test("context-boundaries : un import() dynamique qui franchit une frontière est lu", () => {
  const found = importsIn(
    'async function f() { return import("../../lafoliecoffee/orders/x.js"); }',
  );
  assert.equal(found.length, 1);
  assert.equal(judgeImport("production/a/x.ts", found[0].specifier).kind, "forbidden");
});

test("context-boundaries : un chemin qui remonte jusqu'à src/ puis redescend garde son bloc", () => {
  assert.equal(judgeImport("production/plan/a.ts", "../../production/day/x.js").kind, "ok");
  assert.equal(
    judgeImport("production/plan/a.ts", "../../lafoliecoffee/orders/x.js").kind,
    "forbidden",
  );
});

/** Régression : production-subcontexts ne lisait que `from "…"` — un import() dynamique traversait sans arête. */
test("production-subcontexts : un import() dynamique est une arête", () => {
  assert.deepEqual(
    productionImportsOf("plan/domain/a.ts", DYNAMIC_SOURCE).map(({ target }) => target),
    ["day/x.ts"],
  );
});

/** Régression : « normalize sort par .. » — `../../../production/day/x.js` était écarté comme hors du fournil. */
test("production-subcontexts : un chemin par src/ est rattaché au bon sous-contexte", () => {
  const source = 'import { X } from "../../../production/day/x.js";\n';
  assert.deepEqual(
    productionImportsOf("plan/domain/a.ts", source).map(({ target }) => target),
    ["day/x.ts"],
  );
});

/** Régression : pim-subcontexts ne lisait que `from "…"` — un import() dynamique traversait sans arête. */
test("pim-subcontexts : un import() dynamique est une arête", () => {
  const source = 'const m = () => import("../../catalogue/a.js");\n';
  assert.deepEqual(pimImportsOf("vat-rates/domain/b.ts", source), ["catalogue/a.ts"]);
});

/** Régression : « normalize sort par .. » — `../../../pim/catalogue/a.js` était écarté comme hors du référentiel. */
test("pim-subcontexts : un chemin par src/ est rattaché au bon sous-contexte", () => {
  const source = 'import { X } from "../../../pim/catalogue/a.js";\n';
  assert.deepEqual(pimImportsOf("vat-rates/domain/b.ts", source), ["catalogue/a.ts"]);
});
