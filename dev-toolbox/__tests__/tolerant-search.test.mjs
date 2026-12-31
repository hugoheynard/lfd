// node --test dev-toolbox/__tests__/tolerant-search.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { compareToDebt, handmadeSearches } from "../gates/tolerant-search.mjs";

const lines = (source) => handmadeSearches(source).map(({ line }) => line);

test("voit un repli d'accents écrit à la main, même sur plusieurs lignes", () => {
  assert.deepEqual(lines('const plain = text\n  .normalize("NFD")\n  .toLowerCase();'), [2]);
});

test("voit une comparaison sans casse, qui oublie les accents", () => {
  assert.deepEqual(lines("rows.filter((row) => row.name.toLowerCase().includes(q));"), [1]);
});

test("voit les deux formes en base", () => {
  assert.deepEqual(lines('where: { name: { contains: q, mode: "insensitive" } }'), [1]);
  assert.deepEqual(lines("sql`WHERE name ILIKE ${pattern}`"), [1]);
});

test("ne prend pas une égalité, une forme composée ni un commentaire pour une recherche", () => {
  assert.deepEqual(lines('where: { email: { equals: email, mode: "insensitive" } }'), []);
  assert.deepEqual(lines('text.normalize("NFC")'), []);
  assert.deepEqual(lines('/** `text.normalize("NFD")` */\n// a.toLowerCase().includes(b)'), []);
});

test("refuse ce qui dépasse la dette, et une dette restée trop haute", () => {
  const hit = { line: 1, what: "x" };
  assert.deepEqual(compareToDebt({ "a.ts": [hit, hit], "b.ts": [hit] }, { "a.ts": 1, "c.ts": 2 }), {
    over: [
      { file: "a.ts", count: 2, admitted: 1 },
      { file: "b.ts", count: 1, admitted: 0 },
    ],
    under: [{ file: "c.ts", count: 0, admitted: 2 }],
  });
  assert.deepEqual(compareToDebt({ "a.ts": [hit] }, { "a.ts": 1 }), { over: [], under: [] });
});
