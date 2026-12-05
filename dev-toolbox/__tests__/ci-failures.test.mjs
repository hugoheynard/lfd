import { test } from "node:test";
import assert from "node:assert/strict";

import { signalLines } from "../ci/ci-failures.mjs";

test("garde les lignes d'erreur, sans préfixe de job ni horodatage, sans doublon", () => {
  const log = [
    "Backend\tTests e2e\t2026-12-05T15:00:00.0000000Z ● pricing › coûte le budget",
    "Backend\tTests e2e\t2026-12-05T15:00:00.1000000Z     Expected: 25",
    "Backend\tTests e2e\t2026-12-05T15:00:00.2000000Z rien d'intéressant",
    "Backend\tTests e2e\t2026-12-05T15:00:00.3000000Z ● pricing › coûte le budget",
  ].join("\n");
  assert.deepEqual(signalLines(log), ["● pricing › coûte le budget", "Expected: 25"]);
});

test("s'arrête au nombre demandé", () => {
  const log = ["a\tb\tFAIL x", "a\tb\tFAIL y", "a\tb\tFAIL z"].join("\n");
  assert.equal(signalLines(log, 2).length, 2);
});

test("ignore le bruit des téléchargements de cache", () => {
  assert.deepEqual(signalLines("a\tb\tReceived 205520896 of 414592743 (49.6%)"), []);
});
