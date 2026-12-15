// node --test dev-toolbox/__tests__/folie-shop-subcontexts.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { analyse, contextOf, folieShopModels } from "../gates/folie-shop-subcontexts.mjs";

const SCHEMA = [
  "model FolieShopVariant {",
  "  id String @id",
  '  @@map("variant")',
  '  @@schema("folie_shop")',
  "}",
  "model FolieShopStockLevel {",
  "  id String @id",
  '  @@map("stock_level")',
  '  @@schema("folie_shop")',
  "}",
  "model Order {",
  "  id String @id",
  '  @@schema("public")',
  "}",
].join("\n");
const MODELS = folieShopModels(SCHEMA);
const MAP = { models: { FolieShopVariant: "catalogue", FolieShopStockLevel: "stock" } };

function run(files, map = MAP) {
  return analyse(
    Object.entries(files).map(([path, source]) => ({ path, source })),
    map,
    MODELS,
  );
}

test("carte : seuls les modèles du schéma folie_shop, avec leur table", () => {
  assert.deepEqual(
    MODELS.map((model) => [model.name, model.table]),
    [
      ["FolieShopVariant", "variant"],
      ["FolieShopStockLevel", "stock_level"],
    ],
  );
});

test("le sous-contexte se lit au dossier ; la racine du bloc est à part", () => {
  assert.equal(contextOf("folie-shop/stock/ledger/a.ts"), "stock");
  assert.equal(contextOf("folie-shop/folie-shop.module.ts"), "root");
  assert.equal(contextOf("platform/x.ts"), null);
});

test("entrer par channels/ passe ; par l'intérieur, non", () => {
  const ok = run({
    "folie-shop/stock/a.ts": 'import { R } from "../catalogue/channels/index.js";\n',
  });
  assert.deepEqual(ok.failures, []);
  const ko = run({
    "folie-shop/stock/ledger/a.ts":
      'import type { V } from "../../catalogue/product/domain/variant.js";\n',
  });
  assert.equal(ko.failures.length, 1);
  assert.match(ko.failures[0].message, /stock → folie-shop\/catalogue\/product/);
});

test("de module Nest à module Nest passe ; d'un autre fichier, non", () => {
  const ok = run({
    "folie-shop/stock/stock.module.ts": 'import { M } from "../catalogue/catalogue.module.js";\n',
  });
  assert.deepEqual(ok.failures, []);
  const ko = run({
    "folie-shop/stock/ledger/x.ts": 'import { M } from "../../catalogue/catalogue.module.js";\n',
  });
  assert.equal(ko.failures.length, 1);
});

test("un test qui lit l'intérieur d'un autre sous-contexte est refusé", () => {
  const { failures } = run({
    "folie-shop/stock/__tests__/a.spec.ts":
      'import { X } from "../../catalogue/shared/domain/slug.js";\n',
  });
  assert.equal(failures.length, 1);
});

test("un modèle touché hors de son sous-contexte, en Prisma ou en SQL, est refusé", () => {
  const { failures } = run({
    "folie-shop/catalogue/a.ts": "await this.prisma.folieShopStockLevel.findMany({});\n",
    "folie-shop/catalogue/b.ts": 'await tx.$queryRaw`SELECT 1 FROM "folie_shop"."stock_level"`;\n',
    "folie-shop/stock/c.ts": "await this.prisma.folieShopStockLevel.findMany({});\n",
  });
  assert.deepEqual(
    failures.map((failure) => failure.path),
    ["folie-shop/catalogue/a.ts", "folie-shop/catalogue/b.ts"],
  );
});

test("un commentaire qui cite une table n'y touche pas", () => {
  const { failures } = run({
    "folie-shop/catalogue/a.ts": '// lit "folie_shop"."stock_level" ? non\nexport const x = 1;\n',
  });
  assert.deepEqual(failures, []);
});

test("un modèle sans propriétaire, un propriétaire inconnu, un dossier inconnu sont des problèmes", () => {
  const { problems } = run(
    { "folie-shop/shop/a.ts": "export const x = 1;\n" },
    { models: { FolieShopVariant: "boutique", Ghost: "stock" } },
  );
  assert.equal(problems.length, 4);
});
