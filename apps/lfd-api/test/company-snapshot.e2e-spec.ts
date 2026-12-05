/**
 * E2E de **la société en mémoire** —
 * `documentation/caching-usage/plan-la-societe-en-memoire.md` (lot L1).
 *
 * Ce que seule la base migrée peut dire : une société modifiée sur une
 * colonne de sa forme gardée est vue à la lecture suivante, hors requête comme
 * dans la requête qui l'a écrite ; une colonne hors de la forme ne fait pas
 * monter l'estampille.
 */
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { createCompany } from "./factories.js";
import { runWithRequestContext } from "../src/platform/context/request-context.store.js";
import { Clock } from "../src/platform/time/clock.js";
import { CompanySnapshots } from "../src/lafoliecoffee/shared/company-snapshot/domain/company-snapshot.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e();
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function snapshots(): CompanySnapshots {
  return ctx.app.get(CompanySnapshots);
}

async function companiesStamp(): Promise<bigint | null> {
  const rows = await ctx.prisma.$queryRaw<{ value: bigint }[]>`
    SELECT value FROM "public"."cache_stamps" WHERE subject = 'companies' AND scope = ''
  `;
  return rows[0]?.value ?? null;
}

function inRequest<T>(work: () => Promise<T>): Promise<T> {
  return runWithRequestContext({ now: ctx.app.get(Clock).now(), traceId: "e2e" }, work);
}

describe("la société en mémoire", () => {
  it("rend la société, puis la voit changer de statut à la lecture suivante", async () => {
    const company = await createCompany(ctx.prisma, { status: "active" });

    expect((await snapshots().of(company.id))?.status).toBe("active");
    expect((await snapshots().of(company.id))?.status).toBe("active");

    await ctx.prisma.company.update({ where: { id: company.id }, data: { status: "suspended" } });

    expect((await snapshots().of(company.id))?.status).toBe("suspended");
  });

  it("dans une même requête, voit sa propre écriture", async () => {
    const company = await createCompany(ctx.prisma);

    await inRequest(async () => {
      expect((await snapshots().of(company.id))?.raisonSociale).toBe(company.raisonSociale);
      await ctx.prisma.company.update({
        where: { id: company.id },
        data: { raisonSociale: "Nouvelle raison" },
      });
      expect((await snapshots().of(company.id))?.raisonSociale).toBe("Nouvelle raison");
    });
  });

  it("une colonne hors de la forme gardée ne fait pas monter l'estampille", async () => {
    const company = await createCompany(ctx.prisma);
    const before = await companiesStamp();

    await ctx.prisma.company.update({
      where: { id: company.id },
      data: { siret: "12345678901234" },
    });

    expect(await companiesStamp()).toBe(before);
  });

  it("rend null pour une société inconnue", async () => {
    expect(await snapshots().of("cinconnue000000000000000")).toBeNull();
  });
});
