import { test } from "node:test";
import assert from "node:assert/strict";

import {
  describedReadsIn,
  descriptionFaults,
  writingHandlerLine,
  writingReadsIn,
} from "../gates/agent-reads.mjs";

const route = (decorators, body) => `class C {\n  ${decorators}\n  async m() { ${body} }\n}`;
const COMMAND = "await this.commands.execute(new Trace());";

test("refuse un GET qui exécute une commande", () => {
  assert.equal(writingReadsIn(route('@Get("x.csv")', COMMAND)).length, 1);
});

/** Régression : l'impression du bon passait par `this.recordPrint`, et la porte ne la voyait pas. */
test("refuse un GET qui écrit par une autre méthode de la classe", () => {
  const source = `class C {
    @Get("x.pdf") async pdf() { await this.trace(); }
    @Get() list() { return this.queries.execute(q); }
    private async trace() { await this.write(); }
    private async write() { ${COMMAND} }
  }`;
  assert.deepEqual(
    writingReadsIn(source).map(({ name }) => name),
    ["pdf"],
  );
});

test("laisse un GET qui lit, et un POST qui écrit", () => {
  assert.deepEqual(writingReadsIn(route("@Get()", "await this.queries.execute(q);")), []);
  assert.deepEqual(writingReadsIn(route("@Post()", COMMAND)), []);
});

test("refuse un handler de lecture qui reçoit de quoi écrire", () => {
  const handler = (decorator, type) =>
    `@${decorator}(Q)\nclass H {\n  constructor(private readonly x: ${type}) {}\n}`;
  assert.equal(writingHandlerLine(handler("QueryHandler", "ActivityRecorder")), 3);
  assert.equal(writingHandlerLine(handler("QueryHandler", "OrderReader")), null);
  assert.equal(writingHandlerLine(handler("CommandHandler", "ActivityRecorder")), null);
});

const staff = (decorators, parameters = "") =>
  `@Controller("x")\n@AdminSurface("b2b_orders")\nclass C {\n  ${decorators}\n  m(${parameters}) {}\n}`;
const descriptions = (source) => describedReadsIn(source).map(({ description }) => description);

test("relève la phrase d'une lecture de l'équipe, et son absence", () => {
  assert.deepEqual(descriptions(staff('@Get() @AgentRead("Les commandes du jour")')), [
    "Les commandes du jour",
  ]);
  assert.deepEqual(descriptions(staff("@Get()")), [null]);
  assert.deepEqual(descriptions(staff("@Get() @AgentRead(TEXT)")), [null]);
});

test("n'exige rien de ce que l'annuaire écarte", () => {
  assert.deepEqual(descriptions(staff("@Post()")), []);
  assert.deepEqual(descriptions(staff("@Get()", "@Res() response")), []);
  assert.deepEqual(descriptions(staff('@Get() @Header("Content-Type", "text/csv")')), []);
  assert.deepEqual(descriptions('@Controller("shop")\nclass C { @Get() m() {} }'), []);
});

test("une donnée de santé n'a pas de phrase, et n'en admet pas", () => {
  assert.deepEqual(descriptions(staff("@Get() @HealthDataRead()")), []);
  const both = describedReadsIn(
    staff('@Get() @HealthDataRead() @AgentRead("Les allergies du soir")'),
  );
  assert.equal(descriptionFaults(both.map((read) => ({ file: "a.ts", ...read }))).length, 1);
});

test("refuse une phrase absente, trop courte ou déjà prise", () => {
  const read = (line, description) => ({ file: "a.ts", line, name: "m", description });
  const faults = descriptionFaults([
    read(1, "Les commandes du jour"),
    read(2, null),
    read(3, "Les commandes"),
    read(4, "les commandes du jour"),
  ]);
  assert.deepEqual(
    faults.map(({ line }) => line),
    [2, 3, 4],
  );
});
