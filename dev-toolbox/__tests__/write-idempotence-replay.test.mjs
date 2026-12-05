// node --test dev-toolbox/__tests__/write-idempotence-replay.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  REPLAY_DEBT_FILE,
  registeredScenarioFiles,
  replayCoverageFailures,
  replayDebtIn,
  scenarioKeysIn,
} from "../gates/write-idempotence-replay.mjs";

const CONTROLLER = "apps/lfd-api/src/x/http/things.controller.ts";
const SCENARIOS = "apps/lfd-api/test/write-replay/x-scenarios.ts";
const route = (method, kase = "intent") => ({ file: CONTROLLER, method, line: 7, case: kase });
const key = (method) => `${CONTROLLER}#${method}`;
const scenario = (method) => ({ route: key(method), file: SCENARIOS, line: 3 });

const debtSource = (entries, ceiling = entries.length) =>
  [
    "const UNREPLAYED: readonly string[] = [",
    ...entries.map((e) => `  "x/http/things.controller.ts#${e}",`),
    "];",
    `export const REPLAY_DEBT_CEILING = ${ceiling};`,
  ].join("\n");
const debt = (entries, ceiling) => replayDebtIn(REPLAY_DEBT_FILE, debtSource(entries, ceiling));

const messages = (failures) => failures.map((f) => f.message);

test("lit les clés routeKey en littéral, en gabarit et par constante", () => {
  const source = [
    'const HTTP = "x/http";',
    "export const S = {",
    '  [routeKey("x/http/things.controller.ts", "send")]: () => 1,',
    '  [routeKey(`${HTTP}/things.controller.ts`, "cancel")]: () => 1,',
    "};",
  ].join("\n");
  assert.deepEqual(
    scenarioKeysIn(SCENARIOS, source).map((s) => s.route),
    [key("send"), key("cancel")],
  );
});

test("lit les fichiers de scénarios importés par le registre, pas les types", () => {
  const source = [
    'import { A } from "./a-scenarios.js";',
    'import type { ScenarioSet } from "./scenario.js";',
    'import { B } from "./b-scenarios.js";',
  ].join("\n");
  assert.deepEqual(registeredScenarioFiles(source), [
    "apps/lfd-api/test/write-replay/a-scenarios.ts",
    "apps/lfd-api/test/write-replay/b-scenarios.ts",
  ]);
});

test("passe : chaque route par intention a un scénario ou une dette, plafond accordé", () => {
  const failures = replayCoverageFailures(
    [route("send"), route("cancel"), route("other", "nature")],
    [scenario("send")],
    debt(["cancel"]),
  );
  assert.deepEqual(failures, []);
});

test("refuse une route par intention sans scénario ni dette, à sa ligne", () => {
  const failures = replayCoverageFailures(
    [route("send"), route("lost")],
    [scenario("send")],
    debt([]),
  );
  assert.equal(failures.length, 1);
  assert.equal(failures[0].line, 7);
  assert.match(failures[0].message, /^lost — route « par intention » sans scénario/);
});

test("refuse un scénario qui vise une route disparue ou plus par intention", () => {
  const failures = replayCoverageFailures(
    [route("send"), route("nat", "nature")],
    [scenario("send"), scenario("nat"), scenario("gone")],
    debt([]),
  );
  assert.equal(failures.length, 2);
  assert.ok(messages(failures).every((m) => /n'est plus une route « par intention »/.test(m)));
});

test("refuse une dette qui vise une route disparue", () => {
  const failures = replayCoverageFailures([route("send")], [scenario("send")], debt(["gone"]));
  assert.equal(failures.length, 1);
  assert.match(failures[0].message, /dette de rejeu pour .*#gone/);
  assert.equal(failures[0].file, REPLAY_DEBT_FILE);
});

test("refuse une dette dont la route a déjà son scénario", () => {
  const failures = replayCoverageFailures([route("send")], [scenario("send")], debt(["send"]));
  assert.equal(failures.length, 1);
  assert.match(failures[0].message, /a un scénario et reste inscrite/);
});

test("refuse un plafond désaccordé de la dette", () => {
  const failures = replayCoverageFailures(
    [route("send"), route("cancel")],
    [scenario("send")],
    debt(["cancel"], 3),
  );
  assert.equal(failures.length, 1);
  assert.match(failures[0].message, /REPLAY_DEBT_CEILING vaut 3 pour 1/);
});

test("refuse une clé de scénario qu'elle ne résout pas", () => {
  const [found] = scenarioKeysIn(SCENARIOS, 'const S = { [routeKey(somewhere(), "x")]: 1 };');
  const failures = replayCoverageFailures([], [found], debt([]));
  assert.match(failures[0].message, /ne résout pas/);
});

test("auto-contrôle : aucun scénario lu, ou pas de dette lisible, la porte échoue", () => {
  const none = replayCoverageFailures([route("send")], [], debt([]));
  assert.equal(none.length, 1);
  assert.match(none[0].message, /illisible/);
  const noDebt = replayCoverageFailures(
    [route("send")],
    [scenario("send")],
    replayDebtIn(REPLAY_DEBT_FILE, "export const OTHER = [];"),
  );
  assert.match(noDebt[0].message, /illisible/);
});
