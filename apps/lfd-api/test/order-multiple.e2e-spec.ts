import { randomUUID } from "node:crypto";

import type { CatalogItemView } from "@lfd/contracts";
import type { AdminOrderEstimateView } from "@lfd/backoffice-contracts";
import request from "supertest";

import { CompanyStatus, CustomerRole } from "../src/platform/database/client/client.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { pickupSite } from "./order-factory.js";
import { cardProvidersOverride } from "./card-payments.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/**
 * E2E — **le multiple de commande, refusé partout hors du multiple**
 * (`documentation/catalogue/plan-multiple-de-commande.md`, X3, Q4, Q5).
 *
 * Ce que seul ce niveau prouve : le multiple projeté dans `catalog_items` est
 * celui que la passation, le devis et la saisie de l'équipe lisent, chacun pour
 * SA clientèle. Un refus est un 409 qui n'écrit rien — et l'équipe y est tenue,
 * elle qui ne l'est pas au minimum.
 */

const PRO = "auth0|pro-multiple";
const PERSO = "auth0|perso-multiple";
const SERVICE_DAY = serviceDay();
/** Le croissant à la plaque : par 12 pour un pro, par 6 pour un particulier. */
const PRO_MULTIPLE = 12;
const PUBLIC_MULTIPLE = 6;
const OFF_MULTIPLE = "orders.line.quantity_off_multiple";

let ctx: E2eContext;
let companyId = "";
let buyerId = "";
let persoId = "";
let pickupId = "";

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, cardProvidersOverride("pi_multiple")],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  persoId = (await createUser(ctx.prisma, { auth0Sub: PERSO })).id;
  const buyer = await createUser(ctx.prisma, { auth0Sub: PRO });
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  companyId = company.id;
  buyerId = buyer.id;
  pickupId = await pickupSite(ctx.prisma);
  // Le multiple tel que le fil v20 le projette sur la déclinaison par défaut.
  await ctx.prisma.catalogItem.update({
    where: { sku: "VIE-001-1" },
    data: { proOrderMultiple: PRO_MULTIPLE, publicOrderMultiple: PUBLIC_MULTIPLE },
  });
});

function content(quantity: number): Record<string, unknown> {
  return {
    fulfillmentMethod: "pickup",
    requestedWindow: { start: "07:00", end: "08:00" },
    pickupAddressId: pickupId,
    requestedDeliveryDate: SERVICE_DAY,
    note: "",
    lines: [{ sku: "VIE-001-1", quantity }],
  };
}

function basket(quantity: number, company: string | null): Record<string, unknown> {
  return {
    idempotencyKey: randomUUID(),
    salesTerms: null,
    companyId: company,
    ...content(quantity),
  };
}

function staffOrder(quantity: number): Record<string, unknown> {
  return { companyId, buyerUserId: buyerId, settlement: "link", ...content(quantity) };
}

async function expectRefused(response: request.Response): Promise<void> {
  expect(response.status).toBe(409);
  expect(jsonBody<{ code: string }>(response).code).toBe(OFF_MULTIPLE);
  expect(await ctx.prisma.order.count()).toBe(0);
}

describe("la passation en ligne", () => {
  it("un pro qui demande 15 pour un multiple de 12 : 409, rien d'écrit", async () => {
    const response = await ctx.asSub(PRO).post("/orders").send(basket(15, companyId));

    await expectRefused(response);
    expect(jsonBody<{ message: string }>(response).message).toContain("Choisissez 12 ou 24");
  });

  it("un pro qui demande 24 : la commande passe", async () => {
    await ctx.asSub(PRO).post("/orders").send(basket(24, companyId)).expect(201);
  });

  it("un particulier est tenu à SON multiple, pas à celui des pros", async () => {
    await expectRefused(await ctx.asSub(PERSO).post("/orders").send(basket(15, null)));
    await ctx.asSub(PERSO).post("/orders").send(basket(18, null)).expect(201);
  });
});

describe("le devis de la boutique refuse avant la passation", () => {
  const quote = (quantity: number) =>
    request(ctx.app.getHttpServer())
      .post("/shop/quote")
      .send({ lines: [{ sku: "VIE-001-1", quantity }], fulfillment: null });

  it("hors du multiple public : 409 ; sur le multiple : chiffré", async () => {
    await expectRefused(await quote(PUBLIC_MULTIPLE + 1));
    await quote(PUBLIC_MULTIPLE * 2).expect(200);
  });
});

describe("la commande saisie par l'équipe", () => {
  const staff = () => ctx.asSub(E2E_STAFF_SUB);

  it("le catalogue de saisie sert le multiple PRO", async () => {
    const items = jsonBody<readonly CatalogItemView[]>(
      await staff().get("/admin/catalog/sellable").expect(200),
    );

    expect(items.find((item) => item.sku === "VIE-001-1")?.orderMultiple).toBe(PRO_MULTIPLE);
  });

  it("🔴 15 pour un multiple de 12 : l'équipe est refusée aussi", async () => {
    await expectRefused(
      await staff().post("/admin/orders").set(INTENT_KEY, freshIntent()).send(staffOrder(15)),
    );
  });

  it("24 : la commande de l'équipe passe", async () => {
    await staff()
      .post("/admin/orders")
      .set(INTENT_KEY, freshIntent())
      .send(staffOrder(24))
      .expect(201);
  });

  it("au comptoir, pour un particulier : l'estimation rend le refus de la passation", async () => {
    const estimate = jsonBody<AdminOrderEstimateView>(
      await staff()
        .post("/admin/counter/particular-orders/estimate")
        .send({ buyerUserId: persoId, ...content(PUBLIC_MULTIPLE + 1) })
        .expect(200),
    );

    expect(estimate.refusal?.code).toBe(OFF_MULTIPLE);
  });
});
