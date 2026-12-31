/**
 * E2E de la **recherche du référentiel** (`GET /pim/catalogue/search`) : ce qui
 * ne se prouve qu'ici, l'index servi sous le numéro `pim` se relit après une
 * écriture, et une fiche se trouve sans ses accents.
 */
import type { CatalogueSearchView } from "@lfd/pim-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";

const SEARCH = "/pim/catalogue/search";
const CATEGORIES = "/pim/catalogue/categories";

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

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);

async function search(q: string): Promise<CatalogueSearchView> {
  return jsonBody<CatalogueSearchView>(await staff().get(SEARCH).query({ q }).expect(200));
}

async function createCategory(fr: string): Promise<string> {
  const response = await staff().post(CATEGORIES).send({ name: { fr } }).expect(201);
  return jsonBody<{ id: string }>(response).id;
}

describe("chercher dans le référentiel", () => {
  it("trouve une catégorie sans accent, et voit celle qu'on vient de créer", async () => {
    const first = await createCategory("Pâtisseries");
    expect((await search("patis")).categories.map((hit) => hit.id)).toEqual([first]);

    const second = await createCategory("Pâtisseries fines");
    expect((await search("patis")).categories.map((hit) => hit.id)).toEqual([first, second]);
  });

  it("tolère une faute, seulement quand rien ne répond exactement", async () => {
    const pastries = await createCategory("Pâtisseries");
    expect((await search("patiserie")).categories.map((hit) => hit.id)).toEqual([pastries]);

    const exact = await createCategory("Patiserie du marché");
    expect((await search("patiserie")).categories.map((hit) => hit.id)).toEqual([exact]);
  });

  it("refuse une saisie d'un caractère, et un inconnu", async () => {
    await staff().get(SEARCH).query({ q: "p" }).expect(400);
    await ctx.asSub("inconnu").get(SEARCH).query({ q: "pain" }).expect(403);
  });
});
