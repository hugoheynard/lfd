/**
 * E2E du SIRET d'un compte supprimé : il reste sur la fiche, mais ne retient
 * plus un autre compte (index partiel `companies_siret_unique_when_known`,
 * `siret <> '' AND archived_at IS NULL`).
 *
 * Ce que seul le vrai SQL prouve : l'index et la lecture applicative disent la
 * même règle, et la restauration refuse un SIRET repris depuis.
 *
 * Seule frontière doublée : la signature du jeton staff.
 */
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import type { CreatedCompanyResponse } from "../src/lafoliecoffee/account/http/companies.controller.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CompanyStatus } from "../src/platform/database/client/client.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { createCompany } from "./factories.js";

const SIRET = "81245678900021";

/** Le jeton porteur EST le `sub`. */
const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: AdminTokenVerifier, value: stubAdminVerifier }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub(E2E_STAFF_SUB);
}

/** Un compte ouvert par le staff sur son enseigne et ce SIRET — le vrai handler. */
function openWithSiret(enseigne: string) {
  return staff()
    .post("/admin/companies")
    .set(INTENT_KEY, freshIntent())
    .send({ enseigne, siret: SIRET });
}

async function deletedHolder(): Promise<string> {
  const deleted = await createCompany(ctx.prisma, {
    siret: SIRET,
    status: CompanyStatus.pending,
  });
  await staff()
    .post(`/admin/companies/${deleted.id}/delete`)
    .send({ reason: "Doublon" })
    .expect(204);
  return deleted.id;
}

describe("le SIRET d'un compte supprimé", () => {
  /** Régression : un compte supprimé retenait son SIRET, et plus aucun compte ne pouvait le prendre. */
  it("se libère : un autre compte le prend, et le supprimé le garde", async () => {
    const deletedId = await deletedHolder();

    const created = await openWithSiret("Chalet des Cimes").expect(201);

    const taker = await ctx.prisma.company.findUniqueOrThrow({
      where: { id: jsonBody<CreatedCompanyResponse>(created).id },
      select: { siret: true },
    });
    expect(taker.siret).toBe(SIRET);
    const deleted = await ctx.prisma.company.findUniqueOrThrow({
      where: { id: deletedId },
      select: { siret: true },
    });
    expect(deleted.siret).toBe(SIRET);
  });

  it("refuse la restauration quand il a été repris, en nommant le compte qui le porte", async () => {
    const deletedId = await deletedHolder();
    const created = await openWithSiret("Chalet des Cimes").expect(201);
    const taker = await ctx.prisma.company.findUniqueOrThrow({
      where: { id: jsonBody<CreatedCompanyResponse>(created).id },
      select: { reference: true },
    });

    const refused = await staff().post(`/admin/companies/${deletedId}/restore`).send({});

    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: "account.restore.siret_taken" });
    expect(JSON.stringify(refused.body)).toContain(`${taker.reference} (Chalet des Cimes)`);
    const still = await ctx.prisma.company.findUniqueOrThrow({
      where: { id: deletedId },
      select: { archivedAt: true },
    });
    expect(still.archivedAt).not.toBeNull();
  });

  it("se restaure quand personne ne l'a repris", async () => {
    const deletedId = await deletedHolder();

    await staff().post(`/admin/companies/${deletedId}/restore`).send({}).expect(204);
  });

  it("n'est toujours pas partagé par deux comptes non supprimés", async () => {
    await openWithSiret("Chalet des Cimes").expect(201);

    const refused = await openWithSiret("Refuge du Lac");

    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: "account.company.siret_already_registered" });
  });
});
