// node --test dev-toolbox/__tests__/area-bases.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { areaBases, jobsByArea, provesArea, skippableAreas } from "../ci/area-bases.mjs";

const WORKFLOW = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
const API = ["lint", "e2e 1/2", "e2e 2/2"];
const jobs = (...conclusions) =>
  API.map((name, index) => ({ name, conclusion: conclusions[index] })).filter(
    (job) => job.conclusion !== undefined,
  );
const run = (sha, conclusion, list = []) => ({ sha, conclusion, jobs: list });
const always = () => true;

test("lit dans ci.yml tous les jobs de chaque domaine, éclats dépliés", () => {
  const areas = jobsByArea(WORKFLOW);
  const gated = WORKFLOW.match(/^ {4}if: needs\.changes\.outputs\./gmu).length;
  const names = Object.values(areas).flat();

  assert.equal(new Set(names).size, names.length);
  assert.ok(names.length > gated, "les éclats doivent être dépliés");
  assert.ok(areas.api.includes("Backend B2B · e2e 20/20"));
  assert.ok(areas.api.includes("Backend B2B · typecheck"));
});

test("connaît exactement les domaines que le job Périmètre publie", () => {
  const published = [...WORKFLOW.matchAll(/steps\.scope\.outputs\.(\w+)/gu)].map(
    ([, area]) => area,
  );
  assert.deepEqual(Object.keys(jobsByArea(WORKFLOW)).sort(), [...new Set(published)].sort());
});

test("refuse une condition de périmètre qu'il ne sait pas lire", () => {
  const odd = "jobs:\n  a:\n    name: A\n    if: always() && needs.changes.outputs.api == 'true'\n";
  assert.throws(() => jobsByArea(odd), /illisible/u);
});

test("un domaine est prouvé quand tous ses jobs ont réussi, même dans un run rouge", () => {
  assert.equal(provesArea(run("a", "failure", jobs("success", "success", "success")), API), true);
  assert.equal(provesArea(run("a", "cancelled", jobs("success", "success", "success")), API), true);
});

for (const other of ["failure", "cancelled", "skipped", null]) {
  test(`un seul job « ${other} » retire la preuve`, () => {
    assert.equal(provesArea(run("a", "failure", jobs("success", other, "success")), API), false);
  });
}

test("un éclat absent retire la preuve", () => {
  assert.equal(provesArea(run("a", "failure", jobs("success", "success")), API), false);
});

test("un run entièrement vert prouve aussi ce qu'il a sauté", () => {
  assert.equal(provesArea(run("a", "success"), API), true);
});

test("chaque domaine prend SA preuve la plus récente", () => {
  const runs = [
    run("c", "failure", [
      ...jobs("success", "success", "success"),
      { name: "front", conclusion: "failure" },
    ]),
    run("a", "success"),
  ];
  assert.deepEqual(areaBases(runs, { api: API, front: ["front"] }, "head", always), {
    api: "c",
    front: "a",
  });
});

test("un commit qui n'est pas un ancêtre ne prouve rien", () => {
  assert.deepEqual(
    areaBases([run("x", "success")], { api: API }, "head", () => false),
    { api: "" },
  );
});

test("ne saute que ce que le périmètre écarte depuis la base du domaine", () => {
  const scopes = { a: { api: false, front: true }, b: { api: true, front: false } };
  const from = (base) => scopes[base];
  assert.deepEqual(skippableAreas({ api: "a", front: "a" }, from), ["api"]);
  assert.deepEqual(skippableAreas({ api: "b", front: "b" }, from), ["front"]);
});

test("sans base, ou pour un domaine inconnu du périmètre, rien n'est sauté", () => {
  assert.deepEqual(
    skippableAreas({ api: "", neuf: "a" }, () => ({ api: false })),
    [],
  );
});

test("ci-gate compare chaque job au domaine qui le décide", () => {
  const gate = WORKFLOW.slice(WORKFLOW.indexOf("\n  ci-gate:"));
  for (const [, id, area] of WORKFLOW.matchAll(
    /^ {2}([\w-]+):\n(?:(?! {2}[\w-]+:\n).*\n)*? {4}if: needs\.changes\.outputs\.(\w+) == 'true'/gmu,
  )) {
    const line = gate.split("\n").find((text) => text.trim().startsWith(`${area.toUpperCase()}: `));
    assert.ok(line?.includes(`needs.${id}.result`), `${id} manque à la ligne ${area}`);
  }
});
