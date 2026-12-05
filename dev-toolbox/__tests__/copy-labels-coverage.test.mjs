// node --test dev-toolbox/__tests__/copy-labels-coverage.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MANIFEST,
  knownSegments,
  objectConstants,
  segmentsToName,
  verdict,
} from "../gates/copy-labels-coverage.mjs";

const GLOSSARY_A = `export const GLOSSARY_A: Readonly<Record<string, string>> = {
  abandon: 'Abandon',
  'free': 'Gratuit',
  long:
    'Un libellé sur deux lignes',
};`;
const INDEX = `import { GLOSSARY_A } from './glossary-a';
export const SHOP_COPY_GLOSSARY: Readonly<Record<string, string>> = { ...GLOSSARY_A };`;
const LABELS = `const LABELS: Readonly<Record<string, string>> = { 'empty.title': 'Vide', title: 'Titre' };`;

const manifest = (keys) =>
  JSON.stringify(
    { spaces: [{ space: "cart", entries: keys.map((key) => ({ key, fr: "x" })) }] },
    null,
    2,
  );

test("lit les clés d'un objet littéral, citées ou non, et ses étalements", () => {
  const constants = objectConstants(`${INDEX}\n${GLOSSARY_A}`);
  assert.deepEqual(constants.get("GLOSSARY_A")?.keys, ["abandon", "free", "long"]);
  assert.deepEqual(constants.get("SHOP_COPY_GLOSSARY")?.spreads, ["GLOSSARY_A"]);
});

test("retire l'espace en tête et les rangs", () => {
  assert.deepEqual(segmentsToName("cart.free.0.title", "cart"), ["free", "title"]);
  assert.deepEqual(segmentsToName("other.title", "cart"), ["other", "title"]);
});

test("passe : chaque segment est au glossaire ou parmi les rôles", () => {
  const { known, unresolved } = knownSegments([GLOSSARY_A, INDEX], LABELS);
  assert.deepEqual(unresolved, []);
  const { failures, keys } = verdict(manifest(["cart.free.title", "cart.abandon.2"]), known);
  assert.equal(keys, 2);
  assert.deepEqual(failures, []);
});

test("refuse : un segment sans libellé, nommé une fois, à la ligne de sa clé", () => {
  const { known } = knownSegments([GLOSSARY_A, INDEX], LABELS);
  const text = manifest(["cart.title", "cart.statusNothingDue", "cart.free.statusNothingDue"]);
  const { failures } = verdict(text, known);
  assert.equal(failures.length, 1);
  assert.equal(failures[0]?.file, MANIFEST);
  assert.equal(
    failures[0]?.line,
    text.split("\n").findIndex((l) => l.includes("statusNothingDue")) + 1,
  );
  assert.match(failures[0]?.message ?? "", /« statusNothingDue ».*l'ajouter au glossaire/);
});

test("refuse : un objet du glossaire non étalé ne compte pas", () => {
  const { known } = knownSegments([GLOSSARY_A, "export const SHOP_COPY_GLOSSARY = {};"], LABELS);
  assert.equal(verdict(manifest(["cart.abandon"]), known).failures.length, 1);
});

test("auto-contrôle : un étalement introuvable ou un glossaire absent est signalé", () => {
  assert.deepEqual(knownSegments([INDEX], LABELS).unresolved, ["GLOSSARY_A"]);
  assert.deepEqual(knownSegments([], "").unresolved, ["SHOP_COPY_GLOSSARY", "LABELS"]);
  assert.equal(verdict(JSON.stringify({ spaces: [] }), new Set()).keys, 0);
});
