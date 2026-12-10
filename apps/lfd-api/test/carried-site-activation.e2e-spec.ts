import { randomUUID } from "node:crypto";
/**
 * E2E de **l'activation automatique des sites portés** (plan
 * `documentation/comptes-client/plan-activation-automatique-des-sites.md`,
 * § 2.2, § 2.5, § 2.7).
 *
 * Ce que seul le vrai SQL prouve : la joignabilité se lit dans la transaction
 * du geste (le numéro qu'il vient d'écrire y est vu), la colonne
 * `activation_mode` s'écrit, la boutique reçoit le règlement que la passation
 * accordera, et la passation au compte suit.
 *
 * Le principal est écrit par la factory (même dette que `sous-comptes`) ; le
 * site, son interlocuteur et la commande passent par HTTP.
 */
import type {
  AccountView,
  AdminCompanyFicheView,
  CreatedIdResponse,
  CustomerSheetView,
} from "@lfd/contracts";

import { MAILER } from "../src/mail/templates/mailer.tokens.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { cardProvidersOverride } from "./card-payments.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const SERVICE_DAY = serviceDay();
const HOUSEKEEPER = "auth0|gouvernante-matcha";

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};
/** Aucun courriel ne part d'un e2e. */
const silentMailer = {
  enabled: true,
  send: (): Promise<{ providerId: null }> => Promise.resolve({ providerId: null }),
};

let ctx: E2eContext;
let pickupId = "pickup_absent";

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      cardProvidersOverride("pi_carried"),
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: MAILER, value: silentMailer },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  const point = await ctx.prisma.site.create({
    select: { id: true },
    data: {
      label: "Labo",
      ligne1: "1 rue du Four",
      codePostal: "73150",
      ville: "Val d'Isère",
      pays: "France",
      isDefault: true,
    },
  });
  pickupId = point.id;
});

const admin = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);

/** Un principal actif, au compte. */
async function principal(): Promise<string> {
  const id = (await createCompany(ctx.prisma, { enseigne: "Purple Ski", status: "active" })).id;
  await ctx.prisma.company.update({ where: { id }, data: { grantedTerms: ["monthly"] } });
  return id;
}

/** Un site qui suit la facturation du principal, et sa gouvernante, détentrice. */
async function site(parentId: string): Promise<string> {
  const response = await admin()
    .post(`/admin/companies/${parentId}/sub-accounts`)
    .set(INTENT_KEY, freshIntent())
    .send({ enseigne: "Matcha", follows: ["billing"] })
    .expect(201);
  const id = jsonBody<CreatedIdResponse>(response).id;
  const housekeeper = await createUser(ctx.prisma, { auth0Sub: HOUSEKEEPER });
  await attachTo(ctx.prisma, housekeeper.id, id, CustomerRole.owner);
  return id;
}

/** L'équipe saisit un interlocuteur avec un numéro sur le site. */
async function addPhone(siteId: string): Promise<void> {
  await admin()
    .post(`/admin/companies/${siteId}/contacts`)
    .set(INTENT_KEY, freshIntent())
    .send({
      firstName: "Paul",
      lastName: "Gardien",
      fonction: "Réception",
      email: "reception@matcha.test",
      phone: "06 11 22 33 44",
      role: "orders",
    })
    .expect(201);
}

async function fiche(companyId: string): Promise<AdminCompanyFicheView> {
  return jsonBody<AdminCompanyFicheView>(
    await admin().get(`/admin/companies/${companyId}`).expect(200),
  );
}

async function shopSettlement(siteId: string): Promise<string | undefined> {
  const me = jsonBody<AccountView>(await ctx.asSub(HOUSEKEEPER).get("/me").expect(200));
  return me.companies.find((company) => company.id === siteId)?.accountSettlement;
}

function placeOnAccount() {
  return ctx
    .asSub(HOUSEKEEPER)
    .post("/orders")
    .send({
      idempotencyKey: randomUUID(),
      salesTerms: null,
      requestedDeliveryDate: SERVICE_DAY,
      fulfillmentMethod: "pickup",
      requestedWindow: { start: "07:00", end: "08:00" },
      pickupAddressId: pickupId,
      settlement: "account",
      note: "",
      lines: [{ sku: "VIE-001-1", quantity: 2 }],
    });
}

describe("un site porté par son principal actif", () => {
  it("s'active au numéro que l'équipe saisit, et commande au compte", async () => {
    const parent = await principal();
    const matcha = await site(parent);

    await addPhone(matcha);

    const row = await ctx.prisma.company.findUniqueOrThrow({
      where: { id: matcha },
      select: { status: true, activationMode: true, activatedByStaffId: true },
    });
    expect(row).toMatchObject({ status: "active", activationMode: "carried" });
    expect(row.activatedByStaffId).not.toBeNull();
    expect((await fiche(matcha)).activation?.mode).toBe("carried");
    expect(await shopSettlement(matcha)).toBe("granted");

    await placeOnAccount().expect(201);
    expect(await ctx.prisma.order.count({ where: { companyId: matcha } })).toBe(1);
  });

  it("l'historique de la fiche client nomme le principal qui a porté l'activation", async () => {
    const parent = await principal();
    const matcha = await site(parent);

    await addPhone(matcha);

    const sheet = jsonBody<CustomerSheetView>(
      await admin().get(`/admin/companies/${matcha}/customer-sheet`).expect(200),
    );
    const activated = sheet.timeline.find((entry) => entry.type === "company.activated");
    expect(activated?.carriedBy).toEqual({ id: parent, name: "Purple Ski" });
  });

  it("créé avec un e-mail et un téléphone, naît actif, porté", async () => {
    const parent = await principal();

    const response = await admin()
      .post(`/admin/companies/${parent}/sub-accounts`)
      .set(INTENT_KEY, freshIntent())
      .send({
        enseigne: "Matcha",
        follows: ["billing"],
        contact: { email: "reception@matcha.test", phone: "06 11 22 33 44" },
      })
      .expect(201);
    const matcha = jsonBody<CreatedIdResponse>(response).id;

    const row = await ctx.prisma.company.findUniqueOrThrow({
      where: { id: matcha },
      select: { status: true, activationMode: true, contactEmail: true },
    });
    expect(row).toEqual({
      status: "active",
      activationMode: "carried",
      contactEmail: "reception@matcha.test",
    });
  });

  it("sans numéro, reste en attente : la boutique ne propose pas le compte, la passation le refuse", async () => {
    const parent = await principal();
    const matcha = await site(parent);

    const sheet = await fiche(matcha);
    expect(sheet.status).toBe("pending");
    expect(sheet.gate.carried).toBe(true);
    expect(await shopSettlement(matcha)).toBe("none");

    const refused = await placeOnAccount().expect(409);
    expect(refused.text).toContain("order.terms_not_granted");
    expect(await ctx.prisma.order.count({ where: { companyId: matcha } })).toBe(0);
  });
});
