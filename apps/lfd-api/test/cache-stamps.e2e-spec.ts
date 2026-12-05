/**
 * E2E de **l'estampille générique** —
 * `documentation/caching-usage/plan-l-estampille-generique.md`, § 3 (lot P1).
 *
 * Ce que seule la base migrée peut dire : `attach_cache_stamp` pose ses
 * déclencheurs en `BEFORE`, chaque événement fait monter le compteur (dont
 * `TRUNCATE`), une colonne non suivie et un `ROLLBACK` non, une seconde
 * attache est refusée. Et ce que seul le vrai client peut dire : le signal
 * d'écriture voit une écriture, y compris dans une transaction interactive.
 *
 * `schema-drift` ne compare pas les déclencheurs : c'est ici qu'un
 * déclencheur retiré à la main se verrait, sujet du registre par sujet.
 */
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { CACHE_SUBJECTS } from "../src/platform/cache/cache-subjects.js";
import { PrismaWriteSignal } from "../src/platform/cache/prisma-write-signal.js";
import { runWithRequestContext } from "../src/platform/context/request-context.store.js";
import { Clock } from "../src/platform/time/clock.js";

const SUBJECT = "e2e-widgets";
const TABLE = "e2e_cache_stamp_widgets";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e();
});

afterAll(async () => {
  await ctx.prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "public"."${TABLE}"`);
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await ctx.prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "public"."${TABLE}"`);
  await ctx.prisma.$executeRawUnsafe(
    `CREATE TABLE "public"."${TABLE}" (id int PRIMARY KEY, name text, seen_at text)`,
  );
  await ctx.prisma.$executeRawUnsafe(
    `SELECT "public"."attach_cache_stamp"('${SUBJECT}', 'public', '${TABLE}', ARRAY['name'])`,
  );
});

async function stamp(): Promise<bigint> {
  const rows = await ctx.prisma.$queryRaw<{ value: bigint }[]>`
    SELECT value FROM "public"."cache_stamps" WHERE subject = ${SUBJECT} AND scope = ''
  `;
  const row = rows[0];
  if (row === undefined) {
    throw new TypeError(`aucune estampille pour ${SUBJECT}`);
  }
  return row.value;
}

function run(sql: string): Promise<number> {
  return ctx.prisma.$executeRawUnsafe(sql);
}

describe("l'estampille générique — attach_cache_stamp", () => {
  it("pose la ligne du sujet à 0", async () => {
    expect(await stamp()).toBe(0n);
  });

  it("chaque événement fait monter le compteur, TRUNCATE compris", async () => {
    await run(`INSERT INTO "public"."${TABLE}" VALUES (1, 'a', 'x')`);
    expect(await stamp()).toBe(1n);
    await run(`UPDATE "public"."${TABLE}" SET name = 'b'`);
    expect(await stamp()).toBe(2n);
    await run(`DELETE FROM "public"."${TABLE}"`);
    expect(await stamp()).toBe(3n);
    await run(`TRUNCATE "public"."${TABLE}"`);
    expect(await stamp()).toBe(4n);
  });

  it("une colonne qui n'est pas suivie ne fait rien monter", async () => {
    await run(`INSERT INTO "public"."${TABLE}" VALUES (1, 'a', 'x')`);
    await run(`UPDATE "public"."${TABLE}" SET seen_at = 'y'`);
    expect(await stamp()).toBe(1n);
  });

  it("un ROLLBACK ne fait rien monter", async () => {
    await expect(
      ctx.prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`INSERT INTO "public"."${TABLE}" VALUES (1, 'a', 'x')`);
        throw new TypeError("annulée exprès");
      }),
    ).rejects.toThrow("annulée exprès");
    expect(await stamp()).toBe(0n);
  });

  it("refuse une seconde attache sur la même table", async () => {
    await expect(
      run(`SELECT "public"."attach_cache_stamp"('autre-sujet', 'public', '${TABLE}')`),
    ).rejects.toThrow(/un seul sujet par table/u);
  });

  it("pose les trois déclencheurs en BEFORE, par instruction", async () => {
    const rows = await ctx.prisma.$queryRaw<{ name: string; tgtype: number }[]>`
      SELECT t.tgname AS name, t.tgtype::int AS tgtype
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
       WHERE c.relname = ${TABLE} AND NOT t.tgisinternal
       ORDER BY t.tgname
    `;
    expect(rows.map((row) => row.name)).toEqual([
      `${TABLE}_cache_stamp_truncate`,
      `${TABLE}_cache_stamp_update`,
      `${TABLE}_cache_stamp_write`,
    ]);
    // tgtype : bit 0 = ROW (doit être 0), bit 1 = BEFORE (doit être 1).
    for (const row of rows) {
      expect(row.tgtype & 1).toBe(0);
      expect(row.tgtype & 2).toBe(2);
    }
  });

  it("chaque sujet du registre a ses trois déclencheurs BEFORE sur chacune de ses tables", async () => {
    for (const { subject, tables } of CACHE_SUBJECTS) {
      for (const { schema, table } of tables) {
        const rows = await ctx.prisma.$queryRaw<{ tgtype: number }[]>`
          SELECT t.tgtype::int AS tgtype
            FROM pg_trigger t
            JOIN pg_class c ON c.oid = t.tgrelid
            JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = ${schema} AND c.relname = ${table}
             AND t.tgname LIKE '%\\_cache\\_stamp\\_%' AND NOT t.tgisinternal
        `;
        expect({ subject, table, count: rows.length }).toEqual({ subject, table, count: 3 });
        expect(rows.every((row) => (row.tgtype & 2) === 2)).toBe(true);
      }
    }
  });
});

describe("le signal d'écriture — par le vrai client", () => {
  function inRequest<T>(work: () => Promise<T>): Promise<T> {
    return runWithRequestContext({ now: ctx.app.get(Clock).now(), traceId: "e2e" }, work);
  }

  it("une lecture ne compte pas, une écriture si, dans une transaction interactive aussi", async () => {
    const signal = ctx.app.get(PrismaWriteSignal);
    await inRequest(async () => {
      await ctx.prisma.cacheStamp.findMany();
      expect(signal.writesInRequest()).toBe(0);
      await run(`INSERT INTO "public"."${TABLE}" VALUES (1, 'a', 'x')`);
      const afterDirect = signal.writesInRequest() ?? 0;
      expect(afterDirect).toBeGreaterThan(0);
      await ctx.prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`UPDATE "public"."${TABLE}" SET name = 'b'`);
      });
      expect(signal.writesInRequest() ?? 0).toBeGreaterThan(afterDirect);
    });
  });
});
