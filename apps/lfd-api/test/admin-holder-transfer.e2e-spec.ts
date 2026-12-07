/**
 * E2E de **« Changer l'adresse du détenteur »**
 * (`POST /admin/companies/:companyId/holder/transfer`).
 *
 * Ce que seul le vrai SQL prouve : l'ordre rétrograder → promouvoir sous
 * l'index non différable `memberships_one_owner`, le mur `company_id` dans
 * chaque `WHERE` (une personne qui détient deux sociétés ne perd que celle
 * visée), la course entre deux transferts, et la reprise depuis l'état que
 * laisse un échec de la transaction (la cible déjà gestionnaire).
 *
 * Frontières doublées : la signature du jeton staff et le fournisseur
 * d'identité (un tenant distant). Tout le reste est réel.
 */
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { NO_LOGIN_METHODS } from "../src/lafoliecoffee/account/domain/ports/__tests__/login-method-doubles.js";
import { CustomerIdentityPort } from "../src/lafoliecoffee/account/domain/ports/customer-identity.port.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CustomerRole, UserStatus } from "../src/platform/database/client/client.js";
import type { ProvisionedIdentity } from "../src/platform/shared/identity/provisioned-identity.js";
import { CompanyOwnershipTransfer } from "../src/lafoliecoffee/account/domain/ports/company-ownership-transfer.js";
import { HolderTransferRaceLostError } from "../src/lafoliecoffee/account/domain/errors/holder-transfer-errors.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: "staff-e2e", scopes: [] }),
};

/** Le fournisseur d'identité : une identité neuve par adresse provisionnée. */
const identityDouble: CustomerIdentityPort = {
  ...NO_LOGIN_METHODS,
  changeEmail: (): Promise<void> => Promise.resolve(),
  provision: (input: { readonly email: string }): Promise<ProvisionedIdentity> =>
    Promise.resolve({
      subject: `auth0|${input.email}`,
      passwordSetupUrl: "https://exemple.test/mdp",
    }),
  issuePasswordLink: (): Promise<string> => Promise.resolve("https://exemple.test/mot-de-passe"),
};

const NEXT = {
  firstName: "Christophe",
  lastName: "Dumont",
  fonction: "Chef",
  email: "cuisine@ccas.fr",
  phone: "",
};

let ctx: E2eContext;
let companyId: string;
let formerId: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: CustomerIdentityPort, value: identityDouble },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  companyId = (await createCompany(ctx.prisma)).id;
  const former = await createUser(ctx.prisma, {
    auth0Sub: "auth0|dumont",
    email: "dumont.c@ccas.fr",
    emailVerified: true,
  });
  formerId = former.id;
  await attachTo(ctx.prisma, formerId, companyId, CustomerRole.owner);
});

function transfer(
  holder: typeof NEXT = NEXT,
  intent: string = freshIntent(),
  company: string = companyId,
): ReturnType<ReturnType<E2eContext["asSub"]>["post"]> {
  return ctx
    .asSub("staff-e2e")
    .post(`/admin/companies/${company}/holder/transfer`)
    .set(INTENT_KEY, intent)
    .send(holder);
}

/** Les rattachements d'une société, `userId → rôle`. */
async function rolesOf(company: string = companyId): Promise<Record<string, string>> {
  const rows = await ctx.prisma.membership.findMany({ where: { companyId: company } });
  return Object.fromEntries(rows.map((row) => [row.userId, row.role]));
}

async function userIdOf(email: string): Promise<string> {
  return (await ctx.prisma.user.findFirstOrThrow({ where: { email } })).id;
}

describe("POST /admin/companies/:companyId/holder/transfer", () => {
  it("transfère à une adresse inconnue : identité ouverte, ancien gestionnaire, fiche suivie", async () => {
    const response = await transfer().expect(200);

    expect(jsonBody<{ outcome: string }>(response).outcome).toBe("transferred");
    const targetId = await userIdOf("cuisine@ccas.fr");
    expect(await rolesOf()).toEqual({ [formerId]: "admin", [targetId]: "owner" });
    const company = await ctx.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(company.contactEmail).toBe("cuisine@ccas.fr");
  });

  it("journalise le transfert sans aucune des deux adresses", async () => {
    await transfer().expect(200);
    await ctx.drain();

    const rows = await ctx.prisma.$queryRawUnsafe<{ line: string }[]>(
      `SELECT row_to_json(e)::text AS line FROM growth.activity_events e`,
    );
    const text = rows.map((row) => row.line).join("\n");
    expect(text).toContain("company.ownership_transferred");
    expect(text).not.toContain("cuisine@ccas.fr");
    expect(text).not.toContain("dumont.c@ccas.fr");
  });

  it("prévient l'ancien détenteur à l'adresse de son compte, et lui seul", async () => {
    await transfer().expect(200);

    const notices = await ctx.prisma.mailRequest.findMany({
      where: { template: "customer.holder-transferred" },
      select: { recipient: true },
    });
    expect(notices).toEqual([{ recipient: "dumont.c@ccas.fr" }]);
  });

  it("C0 — la même adresse, à la casse près : rien ne bouge", async () => {
    const response = await transfer({ ...NEXT, email: " Dumont.C@CCAS.fr" }).expect(200);

    expect(jsonBody<{ outcome: string }>(response).outcome).toBe("unchanged");
    expect(await rolesOf()).toEqual({ [formerId]: "owner" });
    expect(
      await ctx.prisma.mailRequest.count({ where: { template: "customer.holder-transferred" } }),
    ).toBe(0);
  });

  it("transfère à un compte invité (lien renvoyé à la boîte), sans en créer un second", async () => {
    const invited = await createUser(ctx.prisma, {
      auth0Sub: "auth0|cuisine",
      email: "cuisine@ccas.fr",
      status: UserStatus.invited,
    });

    await transfer().expect(200);

    expect(await rolesOf()).toEqual({ [formerId]: "admin", [invited.id]: "owner" });
    expect(await ctx.prisma.user.count({ where: { email: "cuisine@ccas.fr" } })).toBe(1);
  });

  it("refuse un compte actif à l'adresse non prouvée, et ne touche à rien", async () => {
    await createUser(ctx.prisma, { auth0Sub: "auth0|libre", email: "cuisine@ccas.fr" });

    await transfer().expect(409);

    expect(await rolesOf()).toEqual({ [formerId]: "owner" });
  });

  it("mur : le détenteur de deux sociétés ne perd que celle visée", async () => {
    const other = (await createCompany(ctx.prisma)).id;
    await attachTo(ctx.prisma, formerId, other, CustomerRole.owner);

    await transfer().expect(200);

    expect(await rolesOf(other)).toEqual({ [formerId]: "owner" });
    expect((await rolesOf())[formerId]).toBe("admin");
  });

  it("la carte du carnet de l'ancien détenteur suit son rattachement", async () => {
    await ctx.prisma.companyContact.create({
      data: { companyId, prenom: "C", nom: "D", email: "Dumont.C@ccas.fr", role: "owner" },
    });

    await transfer().expect(200);

    const card = await ctx.prisma.companyContact.findFirstOrThrow({ where: { companyId } });
    expect(card.role).toBe("admin");
  });

  it("reprise : une cible restée gestionnaire après un échec est promue par le même geste", async () => {
    // L'état exact qu'un échec de la transaction laisse : la cible rattachée
    // `admin` par l'ouverture d'accès, l'ancien toujours détenteur.
    const target = await createUser(ctx.prisma, {
      auth0Sub: "auth0|cuisine",
      email: "cuisine@ccas.fr",
      emailVerified: true,
    });
    await attachTo(ctx.prisma, target.id, companyId, CustomerRole.admin);

    await transfer().expect(200);

    expect(await rolesOf()).toEqual({ [formerId]: "admin", [target.id]: "owner" });
  });

  it("course : deux transferts décidés sur la même fiche, un seul gagne", async () => {
    // Sans `If-Match`, deux gestes successifs sont deux transferts légitimes
    // (le second part du nouveau détenteur). Décidés sur la même lecture, le
    // second est refusé — par la révision, ou par l'écriture conditionnée
    // s'ils se croisent dans la base.
    const { revision } = await ctx.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const responses = await Promise.all([
      transfer().set("If-Match", String(revision)),
      transfer({ ...NEXT, email: "economat@ccas.fr" }).set("If-Match", String(revision)),
    ]);

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const owners = await ctx.prisma.membership.count({ where: { companyId, role: "owner" } });
    expect(owners).toBe(1);
    expect((await rolesOf())[formerId]).toBe("admin");
  });

  it("écriture conditionnée : l'ancien ne détient plus → course perdue, rien n'est écrit", async () => {
    const rival = await createUser(ctx.prisma, { auth0Sub: "auth0|rival", emailVerified: true });
    const target = await createUser(ctx.prisma, { auth0Sub: "auth0|cible", emailVerified: true });
    await attachTo(ctx.prisma, target.id, companyId, CustomerRole.admin);
    const port = ctx.app.get(CompanyOwnershipTransfer);
    const uow = ctx.app.get(UnitOfWork);
    // Un autre geste a confié la société au rival entre-temps.
    await ctx.prisma.membership.updateMany({
      where: { companyId, userId: formerId },
      data: { role: CustomerRole.admin },
    });
    await attachTo(ctx.prisma, rival.id, companyId, CustomerRole.owner);

    await expect(
      uow.run(() => port.transferOwnership(companyId, formerId, target.id)),
    ).rejects.toBeInstanceOf(HolderTransferRaceLostError);
    expect(await rolesOf()).toEqual({
      [formerId]: "admin",
      [rival.id]: "owner",
      [target.id]: "admin",
    });
  });

  it("écriture conditionnée : rejouée après coup, elle dit « déjà fait »", async () => {
    const target = await createUser(ctx.prisma, { auth0Sub: "auth0|cible", emailVerified: true });
    await attachTo(ctx.prisma, target.id, companyId, CustomerRole.admin);
    const port = ctx.app.get(CompanyOwnershipTransfer);
    const uow = ctx.app.get(UnitOfWork);

    await expect(
      uow.run(() => port.transferOwnership(companyId, formerId, target.id)),
    ).resolves.toBe("done");
    await expect(
      uow.run(() => port.transferOwnership(companyId, formerId, target.id)),
    ).resolves.toBe("already_done");
  });
});
