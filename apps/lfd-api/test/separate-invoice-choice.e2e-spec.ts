/**
 * E2E — **le client demande une facture à part, au panier** (plan
 * `documentation/comptabilite/facturation/plan-facturer-une-commande-a-part.md`,
 * § 4.5).
 *
 * Ce que seul le vrai serveur prouve : le réglage écrit sur la fiche puis lu sur
 * le payeur par la case et par la passation, le refus qui n'écrit rien et ne
 * prépare aucune carte, le rejeu qui dit ce que la base porte, et l'e-mail
 * d'accord avec le bon joint.
 *
 * Périodes de facturation, fiche Chorus : écrites par Prisma, même dette que
 * `admin-company-chorus-service.e2e-spec.ts`. Doublés : la signature du jeton
 * (le jeton EST le `sub`) et le prestataire de carte.
 */
import { randomUUID } from "node:crypto";

import {
  type CustomerOrderView,
  type MySeparateInvoiceView,
  type PlacedOrderResponse,
  SEPARATE_INVOICE_CHOICE_ERRORS,
  type SeparateInvoiceChoiceView,
} from "@lfd/contracts";

import { pdfText } from "../src/lafoliecoffee/orders/domain/services/__tests__/pdf-text.js";
import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { CustomerDocumentStore } from "../src/platform/storage/customer-document-store.js";
import { cardProvidersOverride, e2eCardProviders } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { pickupSite } from "./order-factory.js";

const PRINCIPAL_BUYER = "auth0|groupe";
const SITE_BUYER = "auth0|chalet-a";
const LONER = "auth0|chalet-seul";
const GUEST = "auth0|sans-societe";
const SKU = "VIE-001-1";
const SERVICE_DAY = serviceDay();
const FACT = "company.separate_invoice_choice_set";

let ctx: E2eContext;
let principalId = "";
/** Payé par le principal. */
let siteId = "";
/** Site du même principal, à sa propre facturation. */
let lonerId = "";
let pickupId = "";

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, cardProvidersOverride("pi_separate_choice")],
  });
});

afterAll(async () => {
  await ctx.close();
});

/** Une société active, au compte, et son détenteur. */
async function accountCompany(
  name: string,
  buyerSub: string,
  parentCompanyId: string | null,
): Promise<string> {
  const company = await createCompany(ctx.prisma, {
    status: CompanyStatus.active,
    raisonSociale: name,
  });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly], parentCompanyId },
  });
  const buyer = await createUser(ctx.prisma, { auth0Sub: buyerSub });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  return company.id;
}

async function paidBy(companyId: string, parentId: string): Promise<void> {
  await ctx.prisma.company.update({
    where: { id: companyId },
    data: { parentCompanyId: parentId },
  });
  await ctx.prisma.companyFollow.create({
    data: { companyId, parentId, aspect: "billing", validFrom: new Date(daysAgo(30)) },
  });
}

beforeEach(async () => {
  await ctx.reset();
  principalId = await accountCompany("Groupe des Chalets", PRINCIPAL_BUYER, null);
  siteId = await accountCompany("Chalet A", SITE_BUYER, null);
  await paidBy(siteId, principalId);
  lonerId = await accountCompany("Chalet Seul", LONER, principalId);
  await createUser(ctx.prisma, { auth0Sub: GUEST });
  pickupId = await pickupSite(ctx.prisma);
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);
const route = (companyId: string): string =>
  `/admin/companies/${companyId}/separate-invoice-choice`;
const setChoice = (companyId: string, enabled: boolean) =>
  staff().put(route(companyId)).send({ enabled });

async function readChoice(companyId: string): Promise<SeparateInvoiceChoiceView> {
  return jsonBody<SeparateInvoiceChoiceView>(await staff().get(route(companyId)).expect(200));
}

async function accepted(sub: string): Promise<boolean> {
  return jsonBody<MySeparateInvoiceView>(
    await ctx.asSub(sub).get("/me/separate-invoice").expect(200),
  ).accepted;
}

function basket(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    idempotencyKey: randomUUID(),
    salesTerms: null,
    settlement: "account",
    fulfillmentMethod: "pickup",
    requestedWindow: { start: "07:00", end: "08:00" },
    pickupAddressId: pickupId,
    requestedDeliveryDate: SERVICE_DAY,
    note: "",
    lines: [{ sku: SKU, quantity: 6 }],
    separateInvoice: true,
    ...over,
  };
}

const send = (sub: string, over: Record<string, unknown> = {}) =>
  ctx.asSub(sub).post("/orders").send(basket(over));

async function placed(sub: string, over: Record<string, unknown> = {}) {
  return jsonBody<PlacedOrderResponse>(await send(sub, over).expect(201));
}

async function markOf(orderId: string): Promise<string | null> {
  return (await ctx.prisma.order.findUniqueOrThrow({ where: { id: orderId } }))
    .separateInvoiceOrderId;
}

/** Refusée sous ce code : aucune commande, aucune intention de carte. */
async function refused(
  sub: string,
  status: number,
  code: string,
  over: Record<string, unknown> = {},
): Promise<void> {
  const before = {
    orders: await ctx.prisma.order.count(),
    intents: e2eCardProviders(ctx).provider.issued.length,
  };

  const response = await send(sub, over).expect(status);

  expect(jsonBody<{ code: string }>(response).code).toBe(code);
  expect({
    orders: await ctx.prisma.order.count(),
    intents: e2eCardProviders(ctx).provider.issued.length,
  }).toEqual(before);
}

describe("le réglage, sur la fiche du payeur", () => {
  it("fermé par défaut ; ouvert puis refermé, chaque changement signé et journalisé une fois", async () => {
    expect(await readChoice(principalId)).toEqual({
      companyId: principalId,
      enabled: false,
      payer: null,
      inHouse: false,
      recordedBy: null,
      recordedAt: null,
    });

    await setChoice(principalId, false).expect(204);
    expect(await ctx.prisma.companySeparateInvoiceChoice.count()).toBe(0);
    await setChoice(principalId, true).expect(204);
    await setChoice(principalId, true).expect(204);

    const opened = await readChoice(principalId);
    expect(opened.enabled).toBe(true);
    expect(opened.recordedBy).not.toBeNull();
    expect(opened.recordedAt).not.toBeNull();
    await setChoice(principalId, false).expect(204);

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: FACT, subjectId: principalId },
      orderBy: { id: "asc" },
    });
    expect(facts.map((fact) => fact.payload).sort(byEnabled)).toEqual([
      expect.objectContaining({ subjectLabel: "Groupe des Chalets", enabled: false }),
      expect.objectContaining({ subjectLabel: "Groupe des Chalets", enabled: true }),
    ]);
  });

  it("un site payé par son principal : l'ouvrir est refusé, le principal nommé ; rien n'est écrit", async () => {
    const response = await setChoice(siteId, true).expect(409);

    const body = jsonBody<{ code: string; message: string }>(response);
    expect(body.code).toBe(SEPARATE_INVOICE_CHOICE_ERRORS.paidByPrincipal);
    expect(body.message).toContain("Groupe des Chalets");
    expect((await readChoice(siteId)).payer).toEqual({
      companyId: principalId,
      name: "Groupe des Chalets",
    });
    expect(await ctx.prisma.companySeparateInvoiceChoice.count()).toBe(0);
  });

  it("un de nos restaurants : l'ouvrir est refusé ; resté ouvert, il ne sert plus et se referme", async () => {
    await setChoice(lonerId, true).expect(204);
    await staff()
      .put(`/admin/companies/${lonerId}/in-house`)
      .set(INTENT_KEY, freshIntent())
      .send({ inHouse: true })
      .expect(204);

    expect(await accepted(LONER)).toBe(false);
    expect(await readChoice(lonerId)).toMatchObject({ enabled: true, inHouse: true });
    await setChoice(lonerId, false).expect(204);

    const refusal = jsonBody<{ code: string; message: string }>(
      await setChoice(lonerId, true).expect(409),
    );
    expect(refusal.code).toBe(SEPARATE_INVOICE_CHOICE_ERRORS.inHouse);
    expect(refusal.message).toContain("un de nos restaurants");
    expect((await readChoice(lonerId)).enabled).toBe(false);
  });

  it("ouvert avant un rattachement : il ne sert plus, et se referme", async () => {
    await setChoice(lonerId, true).expect(204);
    expect(await accepted(LONER)).toBe(true);
    await paidBy(lonerId, principalId);

    expect(await accepted(LONER)).toBe(false);
    expect(await readChoice(lonerId)).toMatchObject({
      enabled: true,
      payer: { companyId: principalId },
    });
    await setChoice(lonerId, false).expect(204);
    expect((await readChoice(lonerId)).enabled).toBe(false);
  });

  it("société inconnue : 404 ; forme illisible : 400 ; un client n'y entre pas", async () => {
    await staff().get(route("inconnue")).expect(404);
    await setChoice("inconnue", true).expect(404);
    await staff().put(route(principalId)).send({ enabled: "oui" }).expect(400);
    const outsider = await ctx
      .asSub(PRINCIPAL_BUYER)
      .put(route(principalId))
      .send({ enabled: true });
    expect([401, 403]).toContain(outsider.status);
    expect((await readChoice(principalId)).enabled).toBe(false);
  });
});

describe("au panier", () => {
  it("fermé par défaut : la case ne paraît pas, et l'API la refuse", async () => {
    expect(await accepted(PRINCIPAL_BUYER)).toBe(false);

    await refused(PRINCIPAL_BUYER, 409, SEPARATE_INVOICE_CHOICE_ERRORS.notAccepted);
  });

  it("ouvert sur le principal : il vaut pour le site qu'il paie, pas pour celui qui paie les siennes", async () => {
    await setChoice(principalId, true).expect(204);
    expect([await accepted(PRINCIPAL_BUYER), await accepted(SITE_BUYER)]).toEqual([true, true]);
    expect([await accepted(LONER), await accepted(GUEST)]).toEqual([false, false]);

    const order = await placed(SITE_BUYER);

    expect(order).toMatchObject({ settlement: "account", separateInvoice: true });
    expect(await markOf(order.id)).toBe(order.id);
    expect(
      jsonBody<CustomerOrderView>(
        await ctx.asSub(SITE_BUYER).get(`/orders/${order.id}`).expect(200),
      ).separateInvoice,
    ).toEqual({ orderNumber: order.orderNumber });
    await refused(LONER, 409, SEPARATE_INVOICE_CHOICE_ERRORS.notAccepted);
    await refused(GUEST, 409, SEPARATE_INVOICE_CHOICE_ERRORS.notAccepted);
  });

  it("carte, ou règlement non dit : 400, sans intention de paiement", async () => {
    await setChoice(principalId, true).expect(204);

    for (const settlement of ["card", null]) {
      await refused(PRINCIPAL_BUYER, 400, SEPARATE_INVOICE_CHOICE_ERRORS.accountRequired, {
        settlement,
      });
    }
  });

  it("non cochée : la commande et sa réponse sont celles d'avant", async () => {
    await setChoice(principalId, true).expect(204);

    const order = await placed(PRINCIPAL_BUYER, { separateInvoice: false });

    expect(order).not.toHaveProperty("separateInvoice");
    expect(await markOf(order.id)).toBeNull();
  });

  it("refermé : la commande déjà à part le reste, la suivante est refusée", async () => {
    await setChoice(principalId, true).expect(204);
    const order = await placed(PRINCIPAL_BUYER);

    await setChoice(principalId, false).expect(204);

    expect(await markOf(order.id)).toBe(order.id);
    await refused(PRINCIPAL_BUYER, 409, SEPARATE_INVOICE_CHOICE_ERRORS.notAccepted);
  });

  it("rejeu : la réponse dit ce que la base porte, pas ce que le second envoi demande", async () => {
    await setChoice(principalId, true).expect(204);
    const [marked, ordinary] = [randomUUID(), randomUUID()];
    const first = await placed(PRINCIPAL_BUYER, { idempotencyKey: marked });
    const plain = await placed(PRINCIPAL_BUYER, {
      idempotencyKey: ordinary,
      separateInvoice: false,
    });

    const again = await placed(PRINCIPAL_BUYER, { idempotencyKey: marked, separateInvoice: false });
    const plainAgain = await placed(PRINCIPAL_BUYER, { idempotencyKey: ordinary });

    expect(again).toEqual(first);
    expect(plainAgain).toEqual(plain);
    expect(plainAgain).not.toHaveProperty("separateInvoice");
    expect(await ctx.prisma.order.count()).toBe(2);
  });
});

describe("les payeurs à qui il ne sert pas, même ouvert", () => {
  beforeEach(async () => {
    await setChoice(principalId, true).expect(204);
  });

  it("principal suspendu, ou compte de groupe : la case ne paraît pas, sans erreur", async () => {
    await ctx.prisma.company.update({
      where: { id: principalId },
      data: { groupWithoutDelivery: true },
    });
    expect(await accepted(PRINCIPAL_BUYER)).toBe(false);
    expect(await accepted(SITE_BUYER)).toBe(true);

    await ctx.prisma.company.update({
      where: { id: principalId },
      data: { status: CompanyStatus.suspended },
    });

    expect(await accepted(SITE_BUYER)).toBe(false);
  });

  it("un de nos restaurants : ni case, ni commande à part", async () => {
    await staff()
      .put(`/admin/companies/${principalId}/in-house`)
      .set(INTENT_KEY, freshIntent())
      .send({ inHouse: true })
      .expect(204);

    expect(await accepted(PRINCIPAL_BUYER)).toBe(false);
    await refused(PRINCIPAL_BUYER, 409, SEPARATE_INVOICE_CHOICE_ERRORS.notAccepted);
  });

  it("sur devis de période : ni case, ni commande à part, et un refus sans mot interne", async () => {
    await ctx.prisma.company.update({
      where: { id: principalId },
      data: { formeJuridique: "public_state" },
    });
    await ctx.prisma.companyChorusRouting.create({
      data: {
        companyId: principalId,
        commitmentRequired: true,
        serviceCodeRequired: false,
        defaultServiceCode: "",
        commitmentTiming: "on_period_quote",
        checkedOn: new Date(daysAgo(1).slice(0, 10)),
        checkedByStaffId: E2E_STAFF_ID,
      },
    });
    // Un organisme public ne commande que ce que son tarif convenu cite.
    await staff()
      .post(`/admin/pricing/companies/${principalId}/mercuriale`)
      .set(INTENT_KEY, freshIntent())
      .send({
        label: "Tarif convenu",
        validFrom: daysAgo(1),
        validTo: `${serviceDay(60)}T00:00:00.000Z`,
        lines: [{ sku: SKU, unitPriceMillicents: 90_000 }],
      })
      .expect(201);

    expect(await accepted(PRINCIPAL_BUYER)).toBe(false);
    const response = await send(PRINCIPAL_BUYER).expect(409);
    const body = jsonBody<{ code: string; message: string }>(response);
    expect(body.code).toBe(SEPARATE_INVOICE_CHOICE_ERRORS.notAccepted);
    expect(body.message).not.toMatch(/Chorus|devis|fiche/iu);
  });
});

describe("l'e-mail et le bon joint", () => {
  /** Ce que la demande d'e-mail de cette commande porte, et le texte de son bon rangé. */
  async function papersOf(orderId: string) {
    await ctx.drain();
    const requests = await ctx.prisma.outboxMessage.findMany({ where: { type: "mail.requested" } });
    const confirmation = requests
      .map((message) => JSON.stringify(message.payload))
      .find((body) => body.includes(orderId) && body.includes("customer.order-placed"));
    const key = /"([^"]+\.pdf)"/gu;
    const store = ctx.app.get(CustomerDocumentStore);
    const texts: string[] = [];
    for (const [, candidate] of (confirmation ?? "").matchAll(key)) {
      const bytes = await store.readIfPresent(candidate ?? "").catch(() => null);
      if (bytes !== null) {
        texts.push(pdfText(bytes));
      }
    }
    return { mail: confirmation ?? "", paper: texts.join("\n") };
  }

  it("disent tous deux sa propre facture ; une commande ordinaire garde celle du mois", async () => {
    await setChoice(principalId, true).expect(204);
    const separate = await papersOf((await placed(PRINCIPAL_BUYER)).id);
    const ordinary = await papersOf((await placed(PRINCIPAL_BUYER, { separateInvoice: false })).id);

    expect(separate.mail).toContain('"separateInvoice":true');
    expect(separate.paper).toContain("TVA et TTC sur sa propre facture.");
    expect(ordinary.mail).toContain('"settlement":"account"');
    expect(ordinary.mail).not.toContain("separateInvoice");
    expect(ordinary.paper).toContain("TVA et TTC sur la facture du mois.");
  });
});

function byEnabled(a: unknown, b: unknown): number {
  return JSON.stringify(a).localeCompare(JSON.stringify(b));
}
