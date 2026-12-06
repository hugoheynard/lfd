import assert from "node:assert/strict";
import { test } from "node:test";

import { classify } from "../contracts-split/classify.mjs";

test("lu par un seul front : son audience ; par les deux : partagé ; par aucun : l'API", () => {
  const graph = { "a.ts": [], "b.ts": [], "c.ts": [], "d.ts": [] };
  const readers = { "a.ts": ["shop"], "b.ts": ["backoffice"], "c.ts": ["shop", "backoffice"] };
  assert.deepEqual(classify(graph, readers), {
    "a.ts": "shop",
    "b.ts": "backoffice",
    "c.ts": "shared",
    "d.ts": "api",
  });
});

test("ce qu'importe un fichier partagé devient partagé : shared n'importe jamais shop ni backoffice", () => {
  const graph = { "commun.ts": ["boutique.ts"], "boutique.ts": ["profond.ts"], "profond.ts": [] };
  const readers = { "commun.ts": ["shop", "backoffice"], "boutique.ts": ["shop"] };
  assert.deepEqual(classify(graph, readers), {
    "boutique.ts": "shared",
    "commun.ts": "shared",
    "profond.ts": "shared",
  });
});

/**
 * Régression : le baril, compté comme lu, propageait sa lecture à tout ce qu'il
 * réexporte, et 289 fichiers sur 340 sortaient « partagés ».
 */
test("un point d'entrée est lu par qui l'importe, sans propager à ce qu'il réexporte", () => {
  const graph = { "index.ts": ["staff.ts", "login.ts"], "staff.ts": [], "login.ts": [] };
  const readers = { "staff.ts": ["backoffice"], "login.ts": ["shop"] };
  const entries = { "index.ts": ["shop", "backoffice"] };
  assert.deepEqual(classify(graph, readers, entries), {
    "index.ts": "shared",
    "login.ts": "shop",
    "staff.ts": "backoffice",
  });
});

test("un cycle d'imports converge", () => {
  const graph = { "a.ts": ["b.ts"], "b.ts": ["a.ts"] };
  assert.deepEqual(classify(graph, { "a.ts": ["shop"] }), { "a.ts": "shop", "b.ts": "shop" });
});

/**
 * Régression : `shop-values`, la vitrine sans zod que seule la boutique lit,
 * partait dans `@lfd/shop-contracts` ; ses réexports passaient alors par le
 * baril de `@lfd/contracts`, et zod entrait dans le paquet initial de la
 * boutique (budget dépassé de 181 ko).
 */
test("un fichier qui ne fait que réexporter vit là où vivent ses cibles", () => {
  const graph = { "vitrine.ts": ["a.values.ts"], "a.values.ts": [], "login.ts": [] };
  const readers = { "a.values.ts": ["shop", "backoffice"], "login.ts": ["shop"] };
  const entries = { "vitrine.ts": ["shop"] };
  const pure = new Set(["vitrine.ts"]);
  assert.equal(classify(graph, readers, entries, pure)["vitrine.ts"], "shared");
  const shopOnly = { "vitrine.ts": ["login.ts"], "login.ts": [] };
  assert.equal(classify(shopOnly, { "login.ts": ["shop"] }, entries, pure)["vitrine.ts"], "shop");
});
