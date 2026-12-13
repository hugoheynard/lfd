// node --test dev-toolbox/__tests__/prisma-model-prefix.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { modelPrefixViolations } from "../gates/lib/prisma-model-prefix.mjs";

const model = (name, schema) => ({ kind: "model", name, schema });

test("un modèle de folie_shop préfixé FolieShop passe", () => {
  assert.deepEqual(modelPrefixViolations([model("FolieShopProduct", "folie_shop")]), []);
});

test("un modèle de folie_shop sans préfixe est refusé", () => {
  const found = modelPrefixViolations([model("Product", "folie_shop")]);
  assert.equal(found.length, 1);
  assert.match(found[0].message, /commence par `FolieShop`/u);
});

test("un modèle préfixé FolieShop hors de folie_shop est refusé", () => {
  const found = modelPrefixViolations([model("FolieShopProduct", "public")]);
  assert.equal(found.length, 1);
  assert.match(found[0].message, /vit dans `folie_shop`/u);
});

test("les modèles des autres schémas et les enums ne sont pas concernés", () => {
  assert.deepEqual(
    modelPrefixViolations([
      model("Product", "pim"),
      model("Order", "public"),
      { kind: "enum", name: "Size", schema: "folie_shop" },
    ]),
    [],
  );
});
