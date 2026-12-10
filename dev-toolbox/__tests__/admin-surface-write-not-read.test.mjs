// node --test dev-toolbox/__tests__/admin-surface-write-not-read.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { findingsIn } from "../gates/admin-surface-write-not-read.mjs";

const MANY = `@Controller("admin/x")\n@AdminSurface("company_finance", "b2b_accounting")\nexport class X {`;
const ONE = `@Controller("admin/x")\n@AdminSurface("b2b_orders")\nexport class X {`;

test("refuse un POST en :read sur une surface à plusieurs ressources", () => {
  const source = `${MANY}\n  @Post("search")\n  @RequirePermission("b2b_accounting:read")\n  search() {}\n}`;
  assert.equal(findingsIn(source).length, 1);
});

test("lit une liste explicite écrite sur plusieurs lignes", () => {
  const source = `${MANY}\n  @Delete(":id")\n  @RequireAnyPermission(\n    "company_finance:write",\n    "b2b_accounting:read",\n  )\n  drop() {}\n}`;
  assert.equal(findingsIn(source).length, 1);
});

test("laisse passer une écriture en :write, et une lecture en :read", () => {
  const source = `${MANY}\n  @Post()\n  @RequireAnyPermission("company_finance:write", "b2b_accounting:write")\n  w() {}\n\n  @Get()\n  @RequirePermission("b2b_accounting:read")\n  r() {}\n}`;
  assert.deepEqual(findingsIn(source), []);
});

test("ne juge pas une surface à ressource unique", () => {
  const source = `${ONE}\n  @Patch("search")\n  @RequirePermission("b2b_orders:read")\n  search() {}\n}`;
  assert.deepEqual(findingsIn(source), []);
});

test("ignore un exemple en commentaire", () => {
  const source = `${MANY}\n  /*\n  @Post()\n  @RequirePermission("b2b_accounting:read")\n  */\n  @Get()\n  r() {}\n}`;
  assert.deepEqual(findingsIn(source), []);
});
