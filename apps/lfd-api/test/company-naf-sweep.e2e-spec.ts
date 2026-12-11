/**
 * E2E du **rattrapage des codes NAF** (`POST /admin/company-naf/sweep`).
 *
 * Ce que seule cette suite prouve : la route sous `RecomputeGuard`, et en SQL
 * quelles sociétés sont reprises — un SIRET, pas de code, pas supprimée.
 */
import { EstablishmentDirectory } from "../src/lafoliecoffee/account/domain/ports/establishment-directory.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { createCompany } from "./factories.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const ROUTE = "/admin/company-naf/sweep";
const UNKNOWN_SIRET = "55210055400013";

/** L'annuaire, doublé : il connaît tout le monde sauf un SIRET. */
class KnownButOne extends EstablishmentDirectory {
  resolveNaf(siret: string): Promise<string | null> {
    return Promise.resolve(siret === UNKNOWN_SIRET ? null : "56.10A");
  }
}

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: EstablishmentDirectory, value: new KnownButOne() }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

async function company(siret: string, nafCode = ""): Promise<string> {
  const { id } = await createCompany(ctx.prisma, { enseigne: `Maison ${siret}` });
  await ctx.prisma.company.update({ where: { id }, data: { siret, nafCode } });
  return id;
}

async function nafOf(id: string): Promise<string> {
  return (await ctx.prisma.company.findUniqueOrThrow({ where: { id } })).nafCode;
}

it("remplit les codes manquants, et eux seuls", async () => {
  const missing = await company("73282932000074");
  const known = await company("81245678900021", "10.71C");
  const unknown = await company(UNKNOWN_SIRET);
  const withoutSiret = await company("");

  const response = await ctx
    .http()
    .post(ROUTE)
    .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
    .expect(200);

  expect(response.body).toEqual({ missing: 2, tried: 2, filled: 1 });
  expect(await nafOf(missing)).toBe("56.10A");
  expect(await nafOf(known)).toBe("10.71C");
  expect(await nafOf(unknown)).toBe("");
  expect(await nafOf(withoutSiret)).toBe("");
});

it("se refuse sans le jeton de la machine", async () => {
  const response = await ctx.http().post(ROUTE);
  expect([401, 403]).toContain(response.status);
});
