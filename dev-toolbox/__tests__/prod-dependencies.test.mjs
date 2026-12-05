// node --test dev-toolbox/__tests__/prod-dependencies.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { brokenWitnesses, missingIn, packageOf, verdict } from "../gates/prod-dependencies.mjs";

const DEPS = new Set(["@nestjs/common"]);
const DEV = new Set(["pg"]);
const SRC = "apps/lfd-api/src/platform/cache/pg-stamp-feed.ts";

test("passe : dépendances de production, types, modules de Node, chemins relatifs", () => {
  const source = [
    `import { Injectable } from "@nestjs/common";`,
    `import type { Client } from "pg";`,
    `import { type Pool } from "pg";`,
    `import { join } from "node:path";`,
    `import { x } from "./x.js";`,
  ].join("\n");
  assert.deepEqual(verdict([{ path: SRC, source }], DEPS, DEV), []);
});

test("refuse : l'incident pg — un paquet de devDependencies importé en valeur", () => {
  const failures = verdict([{ path: SRC, source: `\nimport { Client } from "pg";` }], DEPS, DEV);
  assert.equal(failures.length, 1);
  assert.equal(failures[0]?.file, SRC);
  assert.equal(failures[0]?.line, 2);
  assert.match(failures[0]?.message ?? "", /« pg », déclaré en devDependencies/);
  assert.match(failures[0]?.message ?? "", /dependencies/);
});

test("refuse : un paquet absent du manifeste, par import nu, dynamique ou ré-export", () => {
  for (const source of [
    `import "sharp";`,
    `const m = await import("sharp");`,
    `export { a } from "sharp";`,
    `import {\n  a,\n  b,\n} from "sharp";`,
  ]) {
    const failures = verdict([{ path: SRC, source }], DEPS, DEV);
    assert.equal(failures.length, 1, source);
    assert.match(failures[0]?.message ?? "", /absent de package\.json/);
  }
});

test("les tests et le client Prisma généré ne sont pas lus", () => {
  const source = `import { Client } from "pg";`;
  const files = [
    { path: "apps/lfd-api/src/x/__tests__/a.ts", source },
    { path: "apps/lfd-api/src/x/a.spec.ts", source },
    { path: "apps/lfd-api/src/platform/database/client/index.ts", source },
  ];
  assert.deepEqual(verdict(files, DEPS, DEV), []);
});

test("le nom de paquet d'un spécificateur", () => {
  assert.equal(packageOf("@scope/pkg/sub"), "@scope/pkg");
  assert.equal(packageOf("lodash/fp"), "lodash");
  assert.equal(packageOf("fs"), null);
  assert.equal(packageOf("node:fs"), null);
  assert.equal(packageOf("../a.js"), null);
});

test("auto-contrôle : les cas témoins passent, et une détection aveugle les fait échouer", () => {
  assert.deepEqual(brokenWitnesses(), []);
  assert.ok(brokenWitnesses(() => []).length > 0);
  assert.deepEqual(missingIn(`// import { Client } from "pg";`, DEPS), []);
});
