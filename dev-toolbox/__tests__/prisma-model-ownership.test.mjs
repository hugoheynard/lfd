// node --test dev-toolbox/__tests__/prisma-model-ownership.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  crossingForeignKeys,
  declaredForeignKeys,
  judgeForeignKeys,
  namesTableInSql,
  touchesDeclared,
} from "../gates/lib/prisma-ownership-rules.mjs";

const INVOICE = { table: "invoice", relation: "invoice" };

test('la chaîne "invoice" seule est une valeur, pas la table', () => {
  for (const source of [
    'const SUBJECT = "invoice";',
    'payments.settle({ subjectType: "invoice", subjectId })',
  ]) {
    assert.equal(touchesDeclared(source, "invoice", INVOICE), false, source);
  }
});

test("la table se reconnaît qualifiée ou derrière un mot-clé SQL", () => {
  for (const source of [
    'SELECT 1 FROM "public"."invoice" i',
    'SELECT 1 FROM "invoice" i',
    "SELECT 1 FROM invoice i",
    'SELECT 1 FROM a JOIN "public"."invoice" ON true',
    'UPDATE "invoice" SET x = 1',
    'INSERT INTO "public"."invoice" (id) VALUES (1)',
    'DELETE FROM "invoice" WHERE false',
  ]) {
    assert.equal(namesTableInSql(source, "invoice"), true, source);
  }
});

test("une table voisine au nom plus long n'est pas la table", () => {
  assert.equal(namesTableInSql('SELECT 1 FROM "public"."invoice_order"', "invoice"), false);
  assert.equal(namesTableInSql("SELECT 1 FROM invoice_order", "invoice"), false);
  assert.equal(namesTableInSql("lu from invoice en prose", "invoice"), false);
});

test("le délégué et la relation suivie touchent toujours le modèle", () => {
  assert.equal(touchesDeclared("this.prisma.invoice.findMany()", "invoice", INVOICE), true);
  assert.equal(
    touchesDeclared(
      "prisma.order.findMany({ include: { invoice: { select } } })",
      "invoice",
      INVOICE,
    ),
    true,
  );
});

const SCHEMA = `
model Invoice {
  id      String @id
  orders  InvoiceOrder[]
  author  StaffUser? @relation(fields: [authorId], references: [id])
  @@schema("public")
}

model InvoiceOrder {
  invoice Invoice @relation(fields: [invoiceId], references: [id], onDelete: Restrict)
}
`;

test("les clés déclarées se lisent du côté qui porte `fields`", () => {
  assert.deepEqual(declaredForeignKeys(SCHEMA), [
    { from: "invoice", field: "author", to: "staffUser" },
    { from: "invoiceOrder", field: "invoice", to: "invoice" },
  ]);
});

test("une clé traverse quand ses deux tables ont deux propriétaires", () => {
  const owners = new Map([
    ["invoice", "invoicing"],
    ["invoiceOrder", "lafoliecoffee"],
  ]);
  assert.deepEqual(crossingForeignKeys(declaredForeignKeys(SCHEMA), owners), [
    { key: "invoiceOrder.invoice → invoice", fromBlock: "lafoliecoffee", toBlock: "invoicing" },
  ]);
});

test("une clé neuve échoue, une entrée qui ne traverse plus aussi", () => {
  const verdict = judgeForeignKeys(
    [{ key: "a.b → c" }, { key: "d.e → f" }],
    [{ key: "a.b → c" }, { key: "x.y → z" }],
  );
  assert.deepEqual(verdict.unadmitted, [{ key: "d.e → f" }]);
  assert.deepEqual(verdict.stale, ["x.y → z"]);
});

test("un nom de relation trop courant ne s'accuse que par la relation qui y mène", () => {
  const ENTRY = { table: "allergen_entry", relation: "entry", through: "allergens" };
  const reads =
    "prisma.x.findMany({ select: { allergens: { select: { entry: { select: { code: true } } } } } })";
  const ledger = "prisma.y.findMany({ select: { entry: { select: { cents: true } } } })";
  assert.equal(touchesDeclared(reads, "allergenEntry", ENTRY), true);
  assert.equal(touchesDeclared(ledger, "allergenEntry", ENTRY), false);
});
