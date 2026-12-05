/**
 * E2E de **l'écoute des estampilles** — plan
 * `documentation/caching-usage/plan-l-ecoute-et-les-droits-du-staff.md`, § 2.
 *
 * Ce que seule la vraie base dit : une écriture validée sur une table attachée
 * arrive par `NOTIFY` à l'écoute de l'application ; à réception, une AUTRE
 * connexion voit la donnée validée ; un `ROLLBACK` n'émet rien. L'écoute vise
 * `DATABASE_LFD_LISTEN_URL`, que `test/setup-env.ts` pose sur la base jetable.
 */
import { Client } from "pg";

import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { PgStampFeed } from "../src/platform/cache/pg-stamp-feed.js";
import { testDatabaseUrl } from "./setup-env.js";

const SUBJECT = "e2e-feed";
const TABLE = "e2e_stamp_feed_widgets";
const WAIT_MS = 5_000;
const POLL_MS = 20;

let ctx: E2eContext;
let feed: PgStampFeed;

beforeAll(async () => {
  ctx = await bootstrapE2e();
  feed = ctx.app.get(PgStampFeed);
});

afterAll(async () => {
  await ctx.prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "public"."${TABLE}"`);
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await ctx.prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "public"."${TABLE}"`);
  await ctx.prisma.$executeRawUnsafe(
    `CREATE TABLE "public"."${TABLE}" (id int PRIMARY KEY, name text)`,
  );
  await ctx.prisma.$executeRawUnsafe(
    `SELECT "public"."attach_cache_stamp"('${SUBJECT}', 'public', '${TABLE}')`,
  );
  await healthy();
});

/** Attend que l'écoute soit saine (elle démarre sans être attendue). */
async function healthy(): Promise<void> {
  await until(() => feed.status().state === "healthy");
}

async function until(condition: () => boolean): Promise<boolean> {
  for (let waited = 0; waited < WAIT_MS; waited += POLL_MS) {
    if (condition()) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return condition();
}

async function stored(): Promise<bigint> {
  const rows = await ctx.prisma.$queryRaw<{ value: bigint }[]>`
    SELECT value FROM "public"."cache_stamps" WHERE subject = ${SUBJECT} AND scope = ''
  `;
  return rows[0]?.value ?? -1n;
}

function known(): bigint {
  return BigInt(feed.latest(SUBJECT) ?? "-1");
}

describe("l'écoute des estampilles — LISTEN cache_stamps", () => {
  it("reçoit l'estampille d'une écriture validée", async () => {
    const before = known();
    await ctx.prisma.$executeRawUnsafe(`INSERT INTO "public"."${TABLE}" VALUES (1, 'a')`);
    expect(await until(() => known() > before)).toBe(true);
  });

  it("à réception, une AUTRE connexion voit la donnée validée", async () => {
    const before = known();
    const other = new Client({ connectionString: testDatabaseUrl() });
    await other.connect();
    try {
      await ctx.prisma.$executeRawUnsafe(`INSERT INTO "public"."${TABLE}" VALUES (2, 'b')`);
      expect(await until(() => known() > before)).toBe(true);
      const seen = await other.query<{ name: string }>(
        `SELECT name FROM "public"."${TABLE}" WHERE id = 2`,
      );
      expect(seen.rows).toEqual([{ name: "b" }]);
    } finally {
      await other.end();
    }
  });

  it("un ROLLBACK n'émet rien", async () => {
    const committed = await stored();
    await ctx.prisma
      .$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`INSERT INTO "public"."${TABLE}" VALUES (3, 'c')`);
        throw new RangeError("annulée exprès");
      })
      .catch((cause: unknown) => {
        if (!(cause instanceof RangeError)) {
          throw cause;
        }
      });
    // Une écriture validée APRÈS : quand elle arrive, une notification de
    // l'annulée serait arrivée avant elle (ordre de validation).
    await ctx.prisma.$executeRawUnsafe(`INSERT INTO "public"."${TABLE}" VALUES (4, 'd')`);
    expect(await until(() => known() > committed)).toBe(true);
    expect(known().toString()).toBe((committed + 1n).toString());
  });
});
