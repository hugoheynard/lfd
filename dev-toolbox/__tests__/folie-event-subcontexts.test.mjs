// node --test dev-toolbox/__tests__/folie-event-subcontexts.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { analyse, contextOf, folieEventModels } from "../gates/folie-event-subcontexts.mjs";

const SCHEMA = [
  "model FolieEventSession {",
  "  id String @id",
  '  @@map("session")',
  '  @@schema("folie_event")',
  "}",
  "model FolieEventSeatStock {",
  "  sessionId String @id",
  '  @@map("seat_stock")',
  '  @@schema("folie_event")',
  "}",
  "model FolieShopVariant {",
  "  id String @id",
  '  @@schema("folie_shop")',
  "}",
].join("\n");
const MODELS = folieEventModels(SCHEMA);
const MAP = { models: { FolieEventSession: "programme", FolieEventSeatStock: "ticketing" } };

function run(files, map = MAP) {
  return analyse(
    Object.entries(files).map(([path, source]) => ({ path, source })),
    map,
    MODELS,
  );
}

test("carte : seuls les modèles du schéma folie_event, avec leur table", () => {
  assert.deepEqual(
    MODELS.map((model) => [model.name, model.table]),
    [
      ["FolieEventSession", "session"],
      ["FolieEventSeatStock", "seat_stock"],
    ],
  );
});

test("le sous-contexte se lit au dossier ; la racine du bloc est à part", () => {
  assert.equal(contextOf("folie-event/ticketing/seats/a.ts"), "ticketing");
  assert.equal(contextOf("folie-event/folie-event.module.ts"), "root");
  assert.equal(contextOf("folie-shop/stock/a.ts"), null);
});

test("le programme lit la billetterie par channels/ ; par l'intérieur, non", () => {
  const ok = run({
    "folie-event/programme/event/application/a.ts":
      'import { TakenSeats } from "../../../ticketing/channels/index.js";\n',
  });
  assert.deepEqual(ok.failures, []);
  const ko = run({
    "folie-event/programme/event/application/a.ts":
      'import { SeatStock } from "../../../ticketing/seats/domain/ports/seat-stock.js";\n',
  });
  assert.equal(ko.failures.length, 1);
  assert.match(ko.failures[0].message, /programme → folie-event\/ticketing\/seats/);
});

test("une table de l'autre, en Prisma ou en SQL, est refusée ; la sienne passe", () => {
  const { failures } = run({
    "folie-event/programme/a.ts": "await this.prisma.folieEventSeatStock.findMany({});\n",
    "folie-event/ticketing/b.ts": 'await tx.$queryRaw`SELECT 1 FROM "folie_event"."session"`;\n',
    "folie-event/ticketing/c.ts": 'await tx.$executeRaw`UPDATE "folie_event"."seat_stock"`;\n',
  });
  assert.deepEqual(
    failures.map((failure) => failure.path),
    ["folie-event/programme/a.ts", "folie-event/ticketing/b.ts"],
  );
});

test("un dossier inconnu sous le bloc est un problème", () => {
  const { problems } = run({ "folie-event/billetterie/a.ts": "export const x = 1;\n" });
  assert.equal(problems.length, 1);
});
