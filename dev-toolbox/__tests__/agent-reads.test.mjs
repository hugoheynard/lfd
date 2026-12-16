import { test } from "node:test";
import assert from "node:assert/strict";

import { writingHandlerLine, writingReadsIn } from "../gates/agent-reads.mjs";

const route = (decorators, body) => `class C {\n  ${decorators}\n  async m() { ${body} }\n}`;
const COMMAND = "await this.commands.execute(new Trace());";

test("refuse un GET qui exécute une commande, sauf exclu de l'annuaire", () => {
  assert.equal(writingReadsIn(route('@Get("x.csv")', COMMAND)).violations.length, 1);
  assert.deepEqual(writingReadsIn(route('@Get("x.csv") @NotForAgent("trace")', COMMAND)), {
    excluded: 1,
    violations: [],
  });
});

test("laisse un GET qui lit, et un POST qui écrit", () => {
  assert.equal(
    writingReadsIn(route("@Get()", "await this.queries.execute(q);")).violations.length,
    0,
  );
  assert.equal(writingReadsIn(route("@Post()", COMMAND)).violations.length, 0);
});

test("refuse un handler de lecture qui reçoit de quoi écrire", () => {
  const handler = (decorator, type) =>
    `@${decorator}(Q)\nclass H {\n  constructor(private readonly x: ${type}) {}\n}`;
  assert.equal(writingHandlerLine(handler("QueryHandler", "ActivityRecorder")), 3);
  assert.equal(writingHandlerLine(handler("QueryHandler", "OrderReader")), null);
  assert.equal(writingHandlerLine(handler("CommandHandler", "ActivityRecorder")), null);
});
