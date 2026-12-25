import { test } from "node:test";
import assert from "node:assert/strict";

import { planTests } from "../pre-push-tests.mjs";

const labels = (plan) => plan.map((step) => step.label);

test("rien de testable : un plan vide", () => {
  assert.deepEqual(planTests(["notes/x.md", "lint/run.mjs", ""]), []);
});

test("une source du backend : les specs liées, par jest", () => {
  const [step] = planTests(["apps/lfd-api/src/orders/a.ts"]);
  assert.match(step.label, /^backend/);
  assert.ok(step.args.includes("--findRelatedTests"));
  assert.ok(step.args.at(-1).endsWith("apps/lfd-api/src/orders/a.ts"));
});

test("une e2e changée ne passe pas par les specs liées", () => {
  assert.deepEqual(planTests(["apps/lfd-api/src/x/a.e2e-spec.ts"]), []);
});

test("un front : un --include par dossier touché, sans doublon", () => {
  const [step] = planTests(
    [
      "apps/lfd-backoffice-frontend/src/app/a/b.ts",
      "apps/lfd-backoffice-frontend/src/app/a/b.html",
      "apps/lfd-backoffice-frontend/src/app/c/d.ts",
    ],
    () => true,
  );
  assert.match(step.label, /lfd-backoffice-frontend — specs de 2 dossier/);
  assert.deepEqual(
    step.args.filter((arg, i) => step.args[i - 1] === "--include"),
    ["src/app/a/**/*.spec.ts", "src/app/c/**/*.spec.ts"],
  );
});

test("le chiffrage touché : le budget de lectures, qui demande la base", () => {
  const plan = planTests(["apps/lfd-api/src/lafoliecoffee/pricing/domain/x.ts"]);
  assert.deepEqual(labels(plan).length, 2);
  assert.equal(plan[1].needsDatabase, true);
  assert.ok(plan[1].args.includes("test/pricing-budget.e2e-spec.ts"));
});

test("hors du chiffrage et du catalogue : pas de budget", () => {
  const plan = planTests(["apps/lfd-api/src/lafoliecoffee/orders/x.ts"]);
  assert.ok(plan.every((step) => step.needsDatabase !== true));
});

test("un dossier sans spec prend celui du dessus, jusqu'à deux crans", () => {
  const withSpecs = (dir) => dir.endsWith("src/app/textes");
  const [step] = planTests(
    ["apps/lfd-backoffice-frontend/src/app/textes/rules/glossary/g.ts"],
    withSpecs,
  );
  assert.deepEqual(
    step.args.filter((arg, i) => step.args[i - 1] === "--include"),
    ["src/app/textes/**/*.spec.ts"],
  );
});

test("aucune spec à deux crans : pas d'étape pour ce front", () => {
  assert.deepEqual(
    planTests(["apps/lfd-backoffice-frontend/src/app/a/b/c/d.ts"], () => false),
    [],
  );
});

test("une migration touchée : les déclencheurs des journaux, qui demandent la base", () => {
  const plan = planTests(["apps/lfd-api/prisma/migrations/20261230110000_x/migration.sql"]);
  assert.equal(plan.length, 1);
  assert.equal(plan[0].needsDatabase, true);
  assert.ok(plan[0].args.includes("test/versions.e2e-spec.ts"));
});
