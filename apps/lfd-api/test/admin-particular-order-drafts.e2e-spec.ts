/**
 * E2E du **brouillon de la commande d'un particulier**
 * (`/admin/counter/particular-order-drafts/:buyerUserId`).
 *
 * Ce que seul le vrai SQL prouve : un brouillon **par personne**, qui survit à
 * l'aller-retour en `jsonb`, relu avec son auteur ; et le mur de la fiche — un
 * inconnu ou le membre d'une société n'en a pas.
 */
import type {
  ParticularOrderDraftResponse,
  ParticularOrderDraftSummaryView,
} from "@lfd/backoffice-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";

const BASE = "/admin/counter/particular-order-drafts";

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

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub("staff-e2e");

async function draftOf(id: string): Promise<ParticularOrderDraftResponse["draft"]> {
  return jsonBody<ParticularOrderDraftResponse>(await staff().get(`${BASE}/${id}`).expect(200))
    .draft;
}

describe(BASE, () => {
  it("garde la saisie et la rend telle quelle, avec sa trace", async () => {
    const { id } = await createUser(ctx.prisma, { auth0Sub: "particulier-1" });
    expect(await draftOf(id)).toBeNull();

    await staff()
      .put(`${BASE}/${id}`)
      .send({
        fulfillmentMethod: "delivery",
        address: { ligne1: "1 rue des", ligne2: "Bât. B", codePostal: "7" },
        deliveryWindow: { end: "09:" },
        settlement: { mode: "third_party_app", appChoice: "other", otherName: "Appli" },
        itemLimitOverrideReason: "vu avec le fournil",
        lines: [{ sku: "VIE-001-1", quantity: 40 }],
      })
      .expect(204);

    expect(await draftOf(id)).toMatchObject({
      buyerUserId: id,
      fulfillmentMethod: "delivery",
      // Une saisie interrompue est gardée telle que tapée, même incomplète.
      address: { ligne1: "1 rue des", ligne2: "Bât. B", codePostal: "7", ville: "" },
      deliveryWindow: { start: "", end: "09:" },
      settlement: { mode: "third_party_app", appChoice: "other", otherName: "Appli" },
      itemLimitOverrideReason: "vu avec le fournil",
      lines: [{ sku: "VIE-001-1", quantity: 40 }],
    });
    const row = await ctx.prisma.particularOrderDraft.findUniqueOrThrow({
      where: { buyerUserId: id },
    });
    expect(row.savedByStaffId).not.toBeNull();
  });

  it("remplace au lieu d'empiler, et liste la personne avec ses coordonnées masquées", async () => {
    const buyer = await createUser(ctx.prisma, { auth0Sub: "particulier-2" });
    await staff().put(`${BASE}/${buyer.id}`).send({ note: "premier" }).expect(204);
    await staff()
      .put(`${BASE}/${buyer.id}`)
      .send({ note: "second", lines: [{ sku: "VIE-001-1", quantity: 3 }] })
      .expect(204);

    expect((await draftOf(buyer.id))?.note).toBe("second");
    const response = await staff().get(BASE).expect(200);
    const listed = jsonBody<ParticularOrderDraftSummaryView[]>(response);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ person: { id: buyer.id }, content: { itemCount: 3 } });
    expect(response.text).not.toContain(buyer.email);

    // Rattachée depuis à une société, la personne ne se commande plus ici.
    const company = await createCompany(ctx.prisma);
    await attachTo(ctx.prisma, buyer.id, company.id);
    expect(jsonBody<unknown[]>(await staff().get(BASE).expect(200))).toEqual([]);
  });

  it("efface, sans s'émouvoir la seconde fois", async () => {
    const { id } = await createUser(ctx.prisma, { auth0Sub: "particulier-3" });
    await staff().put(`${BASE}/${id}`).send({}).expect(204);
    await staff().delete(`${BASE}/${id}`).expect(204);
    await staff().delete(`${BASE}/${id}`).expect(204);
    expect(await draftOf(id)).toBeNull();
  });

  it("refuse une personne inconnue, et le membre d'une société", async () => {
    await staff().get(`${BASE}/inconnue`).expect(404);
    await staff().put(`${BASE}/inconnue`).send({}).expect(404);

    const member = await createUser(ctx.prisma, { auth0Sub: "particulier-4" });
    const company = await createCompany(ctx.prisma);
    await attachTo(ctx.prisma, member.id, company.id);
    await staff().put(`${BASE}/${member.id}`).send({}).expect(409);
    expect(await ctx.prisma.particularOrderDraft.count()).toBe(0);
  });
});
