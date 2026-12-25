// node --test dev-toolbox/__tests__/order-lines-paid-or-prepared.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { readsOf, verdict } from "../gates/order-lines-paid-or-prepared.mjs";

const READER = "lafoliecoffee/orders/infrastructure/x.reader.ts";
const none = { paid: {}, otherTables: {} };
const messagesOf = (files, lists = none) =>
  verdict(files, lists).failures.map(({ message }) => message);
const linesIn = (source, relations = true) => readsOf(source, { relations }).lines.length;

test("les trois formes d'une lecture des lignes se voient, un commentaire non", () => {
  assert.equal(linesIn("await this.prisma.orderLine.findMany({ where })"), 1);
  assert.equal(linesIn('SELECT 1 FROM "public"."order_lines" "l"'), 1);
  assert.equal(linesIn('JOIN "order_lines" ol ON true'), 1);
  assert.equal(linesIn("const S = { lines: { select: { sku: true } } };"), 1);
  assert.equal(linesIn("const S = { lines: LINE_SELECT };"), 1);
  assert.equal(linesIn("order.findMany({ include: { lines: true } })"), 1);
  assert.equal(linesIn('// FROM "order_lines"\n/* orderLine.findMany( */'), 0);
});

test("une écriture, une vue et la colonne JSON d'un manque ne sont pas des lectures", () => {
  assert.equal(linesIn("data: { lines: { create: rows } }"), 0);
  assert.equal(linesIn("orderLine.create({ data })"), 0);
  assert.equal(linesIn("return { lines: row.lines.map(viewOf) };"), 0);
  assert.equal(linesIn("shortfall: { select: { lines: true } }"), 0);
});

test("🔴 des lignes lues sans le cadeau échouent, à la ligne de la lecture", () => {
  const { failures } = verdict(
    [{ path: READER, source: "\n\nprisma.orderLine.findMany({})" }],
    none,
  );
  assert.equal(failures.length, 1);
  assert.equal(failures[0].line, 3);
  assert.match(failures[0].message, /payé ou préparé/);
});

test("le préparé passe : chaque lecture des lignes a la sienne du cadeau", () => {
  const source =
    "const S = { lines: { select: LINE }, gift: PREPARED_GIFT_SELECT };\n" +
    "prisma.orderLine.findMany({}); prisma.orderGift.findMany({});";
  assert.deepEqual(messagesOf([{ path: READER, source }]), []);
  assert.equal(verdict([{ path: READER, source }], none).prepared, 1);
});

test("le payé s'inscrit avec son nombre : une lecture de plus échoue", () => {
  const paid = { [READER]: { reads: 1, reason: "le chiffre d'affaires" } };
  const once = "prisma.orderLine.groupBy({})";
  assert.deepEqual(messagesOf([{ path: READER, source: once }], { ...none, paid }), []);
  assert.match(
    messagesOf([{ path: READER, source: `${once};${once}` }], { ...none, paid })[0],
    /2 fois sans le cadeau, inscrit pour 1/,
  );
});

test("une entrée inutile, trop large ou sans raison est refusée", () => {
  const source = "prisma.orderLine.findMany({}); prisma.orderGift.findMany({});";
  const useless = { [READER]: { reads: 1, reason: "ancienne" } };
  assert.match(messagesOf([{ path: READER, source }], { ...none, paid: useless })[0], /retirer/);
  const mute = { [READER]: { reads: 1, reason: " " } };
  assert.match(
    messagesOf([{ path: READER, source: "prisma.orderLine.count()" }], { ...none, paid: mute })[0],
    /sans raison/,
  );
});

test("une autre table s'inscrit par fichier ou par dossier, sans y cacher une ligne de commande", () => {
  const path = "lafoliecoffee/resupply/infrastructure/y.reader.ts";
  const otherTables = { "lafoliecoffee/resupply/": "les lignes d'un réassort" };
  const relation = "include: { lines: RECEIPT_LINES }";
  assert.deepEqual(messagesOf([{ path, source: relation }], { ...none, otherTables }), []);
  assert.match(
    messagesOf([{ path, source: `${relation}; prisma.orderLine.count()` }], {
      ...none,
      otherTables,
    })[0],
    /payé ou préparé/,
  );
  assert.match(messagesOf([], { ...none, otherTables })[0], /retirer/);
});

test("hors du commerce, une relation `lines` n'est pas jugée ; une lecture directe, si", () => {
  const path = "production/day/infrastructure/z.ts";
  assert.deepEqual(messagesOf([{ path, source: "lines: { select: { sku: true } }" }]), []);
  assert.equal(messagesOf([{ path, source: 'FROM "order_lines"' }]).length, 1);
});
