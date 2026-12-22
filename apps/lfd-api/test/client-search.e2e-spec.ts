/**
 * E2E de la **recherche des clients** (`GET /admin/companies/search`).
 *
 * Ce qui ne se prouve qu'ici : le SQL — pli des accents, clé de téléphone,
 * personnes dédoublonnées, comptes supprimés écartés — et le droit.
 */
import type { ClientSearchView } from "@lfd/backoffice-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";

const ROUTE = "/admin/companies/search";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      {
        token: AdminTokenVerifier,
        value: {
          verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
            Promise.resolve({ subject: token, scopes: [] }),
        },
      },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

async function search(q: string): Promise<ClientSearchView> {
  const response = await ctx.asSub(E2E_STAFF_SUB).get(ROUTE).query({ q }).expect(200);
  return jsonBody<ClientSearchView>(response);
}

describe("chercher un client depuis l'en-tête", () => {
  it("trouve une société sans accent, par sa référence et par son SIRET dicté par groupes", async () => {
    const company = await createCompany(ctx.prisma, { enseigne: "Chalet Mélèze" });
    await createCompany(ctx.prisma, { enseigne: "Autre maison" });
    const groups = company.siret.replace(/(\d{3})(?=\d)/gu, "$1 ");

    for (const q of ["meleze", "MÉLÈZE chalet", company.reference.toLowerCase(), groups]) {
      const { companies } = await search(q);
      expect(companies.map((hit) => hit.companyId)).toEqual([company.id]);
    }
  });

  it("trouve une personne par son nom, son e-mail et son téléphone, une seule fois", async () => {
    const company = await createCompany(ctx.prisma, { enseigne: "Le Comptoir" });
    const user = await createUser(ctx.prisma, {
      auth0Sub: "auth0|lea",
      email: "lea.martin@comptoir.test",
      firstName: "Léa",
      lastName: "Martin",
      phone: "+33 6 12 34 56 78",
    });
    await attachTo(ctx.prisma, user.id, company.id);
    await ctx.prisma.companyContact.create({
      data: {
        companyId: company.id,
        prenom: "Léa",
        nom: "Martin",
        email: "Lea.Martin@comptoir.test",
      },
    });

    for (const q of ["martin lea", "lea.martin@", "06 12 34"]) {
      const { contacts } = await search(q);
      expect(contacts).toHaveLength(1);
      expect(contacts[0]).toMatchObject({
        companyId: company.id,
        companyName: "Le Comptoir",
        name: "Léa Martin",
      });
    }
  });

  it("un `_` ou un `%` tapé reste un caractère", async () => {
    await createCompany(ctx.prisma, { enseigne: "Chalet Arolle" });

    expect((await search("ch_let")).companies).toEqual([]);
    expect((await search("%%")).companies).toEqual([]);
  });

  it("ne propose ni un compte supprimé, ni ses contacts", async () => {
    const company = await createCompany(ctx.prisma, { enseigne: "Maison Fermée" });
    const user = await createUser(ctx.prisma, { auth0Sub: "auth0|zoe", firstName: "Zoé" });
    await attachTo(ctx.prisma, user.id, company.id);
    await ctx.prisma.company.update({
      where: { id: company.id },
      data: {
        archivedAt: new Date(),
        archivedByStaffId: "staff-1",
        archivedByName: "Test",
        archiveReason: "doublon",
      },
    });

    expect((await search("fermee")).companies).toEqual([]);
    expect((await search("zoe")).contacts).toEqual([]);
  });

  it("refuse une saisie d'un caractère, et un inconnu", async () => {
    await ctx.asSub(E2E_STAFF_SUB).get(ROUTE).query({ q: "a" }).expect(400);
    await ctx.asSub("inconnu").get(ROUTE).query({ q: "chalet" }).expect(403);
  });
});
