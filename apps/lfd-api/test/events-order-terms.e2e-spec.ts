/**
 * E2E **le client et le règlement d'un événement**
 * (`documentation/evenements/les-evenements.md`, § 7).
 *
 * Ce que seul le vrai SQL et le vrai câblage prouvent :
 * - le client et ses acheteurs sont lus au commerce par le canal ;
 * - la règle de règlement juge le vrai payeur (crédit, public, maison) ;
 * - les `CHECK` de forme refusent une ligne incohérente écrite en direct ;
 * - le mur `events:write`.
 *
 * Doublées : la signature du jeton staff, et le fournisseur d'identité des clients.
 */
import type { EventDetailView, SetEventOrderTermsPayload } from "@lfd/backoffice-contracts";

import { NO_LOGIN_METHODS } from "../src/lafoliecoffee/account/domain/ports/__tests__/login-method-doubles.js";
import { CustomerIdentityPort } from "../src/lafoliecoffee/account/domain/ports/customer-identity.port.js";
import { CompanyStatus } from "../src/platform/database/client/client.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  type E2eContext,
} from "./e2e-harness.js";
import { createEvent, seedCustomer } from "./events-scene.js";
import { createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const ROUTE = "/admin/events";
const READER_ROLE = {
  key: "lecteur-evenements",
  label: "Lecteur des événements",
  grants: [{ resource: "events", action: "read" }],
} as const;

/** Le tenant Auth0 des clients, distant : hors du sujet. */
const identityDouble: CustomerIdentityPort = {
  ...NO_LOGIN_METHODS,
  changeEmail: () => Promise.resolve(),
  provision: () =>
    Promise.resolve({ subject: "auth0|nouveau", passwordSetupUrl: "https://exemple.test/mdp" }),
  issuePasswordLink: () => Promise.resolve("https://exemple.test/mdp"),
};

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: CustomerIdentityPort, value: identityDouble }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function admin() {
  return ctx.asSub(E2E_STAFF_SUB);
}

function put(eventId: string, payload: SetEventOrderTermsPayload, agent = admin()) {
  return agent.put(`${ROUTE}/${eventId}/order-terms`).send(payload);
}

async function detail(eventId: string): Promise<EventDetailView> {
  return jsonBody<EventDetailView>(await admin().get(`${ROUTE}/${eventId}`).expect(200));
}

/** Un nouveau client ouvert sans crédit et sans e-mail : il naît en attente. */
const NEW_CUSTOMER = {
  raisonSociale: "Halles du Lac SAS",
  enseigne: "Halles du Lac",
  formeJuridique: "SAS",
  siret: "81245678900021",
  vatNumber: "",
  primaryContact: {
    firstName: "Camille",
    lastName: "Roy",
    fonction: "",
    email: "camille@halles.fr",
    phone: "",
  },
  announceHolder: false,
};

describe("poser le client et le règlement", () => {
  it("se relit au détail, noms figés, enseigne d'abord", async () => {
    const id = await createEvent(ctx);
    const who = await seedCustomer(ctx, { onAccount: true });

    await put(id, { ...who, settlement: "account", deposit: null }).expect(204);

    expect((await detail(id)).orderTerms).toEqual({
      companyId: who.companyId,
      companyName: "Office du tourisme",
      buyerUserId: who.buyerUserId,
      buyerName: "Camille Durand",
      settlement: "account",
      deposit: null,
    });
    const row = await ctx.prisma.eventOrderTerms.findUniqueOrThrow({ where: { eventId: id } });
    expect(row.updatedBy).toBe(E2E_STAFF_ID);
  });

  it("un second envoi remplace l'ensemble", async () => {
    const id = await createEvent(ctx);
    const who = await seedCustomer(ctx, { onAccount: true });
    await put(id, { ...who, settlement: "account", deposit: null }).expect(204);
    await put(id, { ...who, settlement: "link", deposit: null }).expect(204);
    expect((await detail(id)).orderTerms?.settlement).toBe("link");
    expect(await ctx.prisma.eventOrderTerms.count()).toBe(1);
  });

  it("l'acompte : une somme, puis un pourcentage, puis aucun", async () => {
    const id = await createEvent(ctx);
    const base = await seedCustomer(ctx);
    for (const deposit of [
      { kind: "amount", amountCents: 50_000 } as const,
      { kind: "percent", percent: 30 } as const,
      null,
    ]) {
      await put(id, { ...base, settlement: "transfer", deposit }).expect(204);
      expect((await detail(id)).orderTerms).toMatchObject({ settlement: "transfer", deposit });
    }
  });

  it("un client en attente règle par virement avec acompte, jamais au compte", async () => {
    const opened = await admin()
      .post("/admin/companies")
      .set(INTENT_KEY, freshIntent())
      .send(NEW_CUSTOMER)
      .expect(201);
    const companyId = jsonBody<{ id: string }>(opened).id;
    const holder = await ctx.prisma.membership.findFirstOrThrow({
      where: { companyId },
      include: { user: true, company: true },
    });
    // Le compte est bien celui que le Comptoir refuse encore.
    expect(holder).toMatchObject({ user: { status: "invited" }, company: { status: "pending" } });
    await admin().get(`/admin/counter/customers/${companyId}`).expect(404);

    const id = await createEvent(ctx);
    const base = { companyId, buyerUserId: holder.userId };
    const deposit = { kind: "percent", percent: 40 } as const;
    await put(id, { ...base, settlement: "account", deposit: null }).expect(409);
    await put(id, { ...base, settlement: "transfer", deposit }).expect(204);

    expect((await detail(id)).orderTerms).toMatchObject({
      companyId,
      companyName: "Halles du Lac",
      buyerName: "Camille Roy",
      settlement: "transfer",
      deposit,
    });
  });

  it("un renommage garde les termes", async () => {
    const id = await createEvent(ctx);
    const who = await seedCustomer(ctx, { onAccount: true });
    await put(id, { ...who, settlement: "account", deposit: null }).expect(204);
    await admin().patch(`${ROUTE}/${id}`).send({ name: "Mariage" }).expect(204);
    expect((await detail(id)).orderTerms?.companyId).toBe(who.companyId);
  });
});

describe("les refus", () => {
  async function refused(
    payload: SetEventOrderTermsPayload,
    status: number,
    code: string,
  ): Promise<void> {
    const id = await createEvent(ctx);
    const response = await put(id, payload);
    expect({ status: response.status, code: jsonBody<{ code: string }>(response).code }).toEqual({
      status,
      code,
    });
    expect((await detail(id)).orderTerms).toBeNull();
  }

  it("le compte sans crédit, et l'interne pour un client ordinaire", async () => {
    const who = await seedCustomer(ctx);
    const base = who;
    await refused(
      { ...base, settlement: "account", deposit: null },
      409,
      "events.order_terms.account_refused",
    );
    await refused(
      { ...base, settlement: "in_house", deposit: null },
      409,
      "events.order_terms.not_in_house",
    );
  });

  it("le lien pour un organisme public", async () => {
    const who = await seedCustomer(ctx, { onAccount: true, formeJuridique: "public_state" });
    await refused(
      { ...who, settlement: "link", deposit: null },
      409,
      "events.order_terms.public_payer_link",
    );
  });

  it("un acompte au compte, un acompte mal formé, un client supprimé ou suspendu", async () => {
    const who = await seedCustomer(ctx, { onAccount: true });
    const base = who;
    const deposit = { kind: "percent", percent: 30 } as const;
    await refused(
      { ...base, settlement: "account", deposit },
      409,
      "events.order_terms.deposit_not_allowed",
    );
    const id = await createEvent(ctx);
    await put(id, {
      ...base,
      settlement: "transfer",
      deposit: { kind: "percent", percent: 101 },
    }).expect(400);

    const transfer = { ...base, settlement: "transfer", deposit: null } as const;
    await ctx.prisma.company.update({
      where: { id: who.companyId },
      data: { status: CompanyStatus.suspended },
    });
    await refused(transfer, 404, "events.order_terms.customer_not_found");
    await ctx.prisma.company.update({
      where: { id: who.companyId },
      data: { status: CompanyStatus.pending },
    });
    await admin()
      .post(`/admin/companies/${who.companyId}/delete`)
      .send({ reason: "Ouvert par erreur" })
      .expect(204);
    await refused(transfer, 404, "events.order_terms.customer_not_found");
  });

  it("un site se juge sur son payeur : au compte s'il est actif, jamais en attente", async () => {
    const group = await seedCustomer(ctx, { onAccount: true });
    const site = await seedCustomer(ctx);
    await ctx.prisma.company.update({
      where: { id: site.companyId },
      data: { parentCompanyId: group.companyId },
    });
    await admin()
      .post(`/admin/companies/${site.companyId}/follows`)
      .send({ aspect: "billing" })
      .expect(204);
    const payload = {
      ...site,
      settlement: "account",
      deposit: null,
    } as const;
    await put(await createEvent(ctx), payload).expect(204);

    await ctx.prisma.company.update({
      where: { id: site.companyId },
      data: { status: CompanyStatus.pending },
    });
    await refused(payload, 409, "events.order_terms.account_refused");
  });

  it("un membre désactivé n'est plus un acheteur", async () => {
    const who = await seedCustomer(ctx, { onAccount: true });
    await ctx.prisma.user.update({
      where: { id: who.buyerUserId },
      data: { status: "disabled" },
    });
    await refused(
      { ...who, settlement: "account", deposit: null },
      409,
      "events.order_terms.buyer_unknown",
    );
  });

  it("un payeur maison : tout sauf l'interne", async () => {
    const who = await seedCustomer(ctx);
    await admin()
      .put(`/admin/companies/${who.companyId}/in-house`)
      .set(INTENT_KEY, freshIntent())
      .send({ inHouse: true })
      .expect(204);
    const base = who;
    await refused(
      { ...base, settlement: "link", deposit: null },
      409,
      "events.order_terms.in_house_payer",
    );

    const id = await createEvent(ctx);
    await put(id, { ...base, settlement: "in_house", deposit: null }).expect(204);
    expect((await detail(id)).orderTerms?.settlement).toBe("in_house");
  });

  it("un client inconnu, un acheteur d'un autre client", async () => {
    const who = await seedCustomer(ctx, { onAccount: true });
    const other = await createUser(ctx.prisma, { auth0Sub: "auth0|etranger" });
    const base = { ...who, settlement: "account", deposit: null } as const;
    await refused({ ...base, companyId: "inconnu" }, 404, "events.order_terms.customer_not_found");
    await refused({ ...base, buyerUserId: other.id }, 409, "events.order_terms.buyer_unknown");
  });

  it("un événement archivé (409) ou inconnu (404)", async () => {
    const id = await createEvent(ctx);
    const who = await seedCustomer(ctx, { onAccount: true });
    const payload = { ...who, settlement: "account", deposit: null } as const;
    await admin().delete(`${ROUTE}/${id}`).expect(204);
    await put(id, payload).expect(409);
    await put("inconnu", payload).expect(404);
    expect(await ctx.prisma.eventOrderTerms.count()).toBe(0);
  });

  it("🔴 la base refuse une ligne incohérente, même écrite en direct", async () => {
    const id = await createEvent(ctx);
    const who = await seedCustomer(ctx, { onAccount: true });
    await put(id, { ...who, settlement: "account", deposit: null }).expect(204);
    const where = { eventId: id };
    await expect(
      ctx.prisma.eventOrderTerms.update({ where, data: { settlement: "cash" } }),
    ).rejects.toThrow(/event_order_terms_settlement_known/u);
    for (const data of [
      // Au compte : pas d'acompte.
      { depositKind: "percent", depositPercent: 30 },
      { settlement: "transfer", depositKind: "amount" },
      { settlement: "transfer", depositKind: "percent", depositPercent: 101 },
      { settlement: "transfer", depositAmountCents: 100 },
    ]) {
      await expect(ctx.prisma.eventOrderTerms.update({ where, data })).rejects.toThrow(
        /event_order_terms_deposit_shape/u,
      );
    }
  });
});

describe("le droit `events:write`", () => {
  it("un lecteur des événements ne pose pas les termes", async () => {
    const id = await createEvent(ctx);
    const who = await seedCustomer(ctx, { onAccount: true });
    await admin().post("/admin/staff-roles").send(READER_ROLE).expect(201);
    const reader = await staffWithRole(ctx, "lecteur", READER_ROLE.key);
    await put(id, { ...who, settlement: "account", deposit: null }, reader.agent).expect(403);
    expect(await ctx.prisma.eventOrderTerms.count()).toBe(0);
  });
});
