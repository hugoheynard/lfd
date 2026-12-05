// node --test dev-toolbox/__tests__/database-clients.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { clientsIn, verdict } from "../gates/database-clients.mjs";

const PG = 'import { Client } from "pg";\nconst c = new Client({});';

test("voit l'import de pg et le client qu'il construit", () => {
  assert.deepEqual(
    clientsIn(PG).map((found) => found.line),
    [1, 2],
  );
});

test("un import typé de pg, un commentaire, un autre `Client` ne comptent pas", () => {
  assert.deepEqual(clientsIn('import type { Client } from "pg";\n// new Client()'), []);
  assert.deepEqual(clientsIn('import { Client } from "other";\nnew Client();'), []);
});

test("voit un second client Prisma", () => {
  assert.equal(clientsIn("const p = new PrismaClient({});").length, 1);
  assert.equal(clientsIn("class X extends PrismaClient {}").length, 1);
  assert.equal(clientsIn("new PrismaService(config)").length, 1);
});

test("platform/database/ et l'écoute sont admis, les tests aussi", () => {
  assert.deepEqual(
    verdict([
      {
        path: "apps/lfd-api/src/platform/database/prisma.service.ts",
        source: "class P extends PrismaClient {}",
      },
      { path: "apps/lfd-api/src/platform/cache/pg-stamp-feed.ts", source: PG },
      { path: "apps/lfd-api/src/x/__tests__/a.spec.ts", source: PG },
    ]),
    [],
  );
});

test("ailleurs, échoue avec le fichier et la ligne", () => {
  const failures = verdict([{ path: "apps/lfd-api/src/staff/x.ts", source: PG }]);
  assert.equal(failures.length, 2);
  assert.equal(failures[0].file, "apps/lfd-api/src/staff/x.ts");
  assert.equal(failures[0].line, 1);
  assert.match(failures[0].message, /^importe le paquet `pg`/);
});
