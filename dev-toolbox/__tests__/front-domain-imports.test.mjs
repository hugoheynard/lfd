// node --test dev-toolbox/__tests__/front-domain-imports.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { verdict } from "../gates/front-domain-imports.mjs";

const file = (path, ...targets) => ({
  path,
  source: targets.map((t) => `import { X } from "${t}";`).join("\n"),
});

test("admet : un écran qui en assemble un autre, et une lecture de la base", () => {
  const files = [
    file("event-page/event-page.ts", "../purchase-form/purchase-form", "../shared/dates"),
    file("purchase-form/purchase-form.ts", "../shared/dates", "./countdown/countdown"),
  ];
  assert.deepEqual(verdict(files, { base: ["shared"] }), []);
});

test("refuse : deux dossiers qui s'importent l'un l'autre, avec la ligne", () => {
  const failures = verdict([
    file("orders/a.ts", "../shared/dates", "../billing/b"),
    file("billing/b.ts", "../orders/a"),
  ]);
  assert.equal(failures.length, 2);
  assert.equal(failures[0].line, 2);
  assert.match(failures[0].message, /orders → billing → orders/);
});

test("refuse : un cycle par un intermédiaire, même en import dynamique", () => {
  const failures = verdict([
    file("a/a.ts", "../b/b"),
    file("b/b.ts", "../c/c"),
    { path: "c/c.ts", source: 'const load = () => import("../a/a");' },
  ]);
  assert.equal(failures.length, 3);
  assert.match(failures[2].message, /c → a → b → c/);
});

test("refuse : un dossier de base qui importe un écran", () => {
  const [failure, ...rest] = verdict([file("shared/x.ts", "../event-page/event-page")], {
    base: ["shared"],
  });
  assert.equal(rest.length, 0);
  assert.match(failure.message, /dossier de base `shared`/);
});

test("refuse : un dossier qui importe la racine ; admet ses autres fichiers", () => {
  const failures = verdict([file("tickets/t.ts", "../app.routes", "../event.views")]);
  assert.equal(failures.length, 1);
  assert.match(failures[0].message, /racine de l'app/);
});

test("rangé par métier : un métier n'en importe pas un autre", () => {
  const failures = verdict([
    file("features/venues/data/v.ts", "../../refunds/data/r", "../../../domain/client/c"),
    file("features/venues/page/p.ts", "../data/v"),
  ]);
  assert.equal(failures.length, 1);
  assert.match(failures[0].message, /`features\/venues` importe le métier `features\/refunds`/);
});

test("rangé par métier : le cadre ne lit d'un métier que ses routes", () => {
  const failures = verdict([
    file("shell/menu.ts", "../features/venues/venues.routes", "../features/venues/data/v"),
    file("domain/client/c.ts", "../../features/venues/data/v"),
    file("shared/dates.ts", "../domain/client/c"),
    file("features/venues/venues.routes.ts"),
  ]);
  assert.deepEqual(
    failures.map((f) => f.file),
    ["shell/menu.ts", "domain/client/c.ts", "shared/dates.ts"],
  );
});

test("un import en commentaire ne compte pas", () => {
  assert.deepEqual(
    verdict([
      { path: "a/a.ts", source: '// import { B } from "../b/b";' },
      file("b/b.ts", "../a/a"),
    ]),
    [],
  );
});
