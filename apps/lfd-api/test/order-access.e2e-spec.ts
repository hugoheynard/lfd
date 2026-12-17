/**
 * E2E : **« Qui peut le commander »** (`documentation/catalogue/plan-qui-peut-commander.md`).
 *
 * Ce que seul le vrai SQL prouve : un article « Équipe seulement » n'existe
 * pour aucun client — rayon, options, devis, commande, devis d'une demande de
 * modification —, la saisie de l'équipe le vend au compte d'un pro, et le
 * rayon que le client relit ensuite ne le contient toujours pas.
 *
 * Doublée : la signature des jetons (le jeton EST le `sub`).
 */
import type { OrderAccess, CustomerShelfPricesView } from "@lfd/backoffice-contracts";
import type { ShopCatalogueView, ShopOptionGroupsView } from "@lfd/contracts";
import { randomUUID } from "node:crypto";
import request from "supertest";

import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { markCustomRecipe } from "./custom-recipe-fixture.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { pickupSite } from "./order-factory.js";

/** Le plat : la baguette du catalogue e2e. */
const MEAL = "PAI-001-1";
/** Un article ouvert à tous. */
const OPEN = "VIE-001-1";
const MEMBER = "auth0|order-access";

let ctx: E2eContext;
let companyId = "";
let buyerId = "";
let pickupId = "";

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  pickupId = await pickupSite(ctx.prisma);
  companyId = (await createCompany(ctx.prisma, { status: CompanyStatus.active })).id;
  await ctx.prisma.company.update({
    where: { id: companyId },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const user = await createUser(ctx.prisma, { auth0Sub: MEMBER });
  buyerId = user.id;
  await attachTo(ctx.prisma, user.id, companyId, CustomerRole.owner);
});

const staff = (): request.Agent => ctx.asSub(E2E_STAFF_SUB);
const member = (): request.Agent => ctx.asSub(MEMBER);

const setAccess = (access: OrderAccess, sku = MEAL) =>
  staff().put(`/admin/catalog/${sku}/order-access`).send({ access });

async function shelfSkus(path: string, agent?: request.Agent): Promise<readonly string[]> {
  const asked = agent === undefined ? request(ctx.app.getHttpServer()).get(path) : agent.get(path);
  return jsonBody<ShopCatalogueView>(await asked.expect(200)).items.map((item) => item.sku);
}

const myShelf = () => shelfSkus("/shop/catalogue/mine", member());

function content(sku: string): Record<string, unknown> {
  return {
    requestedDeliveryDate: serviceDay(),
    fulfillmentMethod: "pickup",
    pickupAddressId: pickupId,
    requestedWindow: { start: "07:00", end: "08:00" },
    note: "",
    lines: [{ sku, quantity: 2 }],
  };
}

const placeByStaff = (sku: string) =>
  staff()
    .post("/admin/orders")
    .set(INTENT_KEY, freshIntent())
    .send({ companyId, buyerUserId: buyerId, settlement: "account", ...content(sku) });

describe("« Équipe seulement »", () => {
  it("n'existe pour aucun client : rayons, devis, commande", async () => {
    expect(await myShelf()).toContain(MEAL);
    await setAccess("staff_only").expect(204);

    expect(await myShelf()).not.toContain(MEAL);
    expect(await myShelf()).toContain(OPEN);
    expect(await shelfSkus("/shop/catalogue")).not.toContain(MEAL);
    expect(await shelfSkus("/shop/catalogue?audience=pro")).not.toContain(MEAL);
    const quoted = await member()
      .post("/shop/quote/mine")
      .send({ lines: [{ sku: MEAL, quantity: 1 }], fulfillment: null })
      .expect(400);
    expect(jsonBody<{ code: string }>(quoted).code).toBe("orders.sku.unknown");
    await member()
      .post("/orders")
      .send({
        ...content(MEAL),
        idempotencyKey: randomUUID(),
        salesTerms: null,
        deliveryAddress: null,
        deliveryAddressId: null,
      })
      .expect(400);
  });

  it("🔴 l'équipe le vend au compte, et le rayon du client relu ensuite ne le contient pas", async () => {
    await setAccess("staff_only").expect(204);

    const table = jsonBody<CustomerShelfPricesView>(
      await staff().get(`/admin/catalog/companies/${companyId}/shelf-prices`).expect(200),
    );
    const meal = table.items.find((item) => item.sku === MEAL);
    expect(meal?.unitPriceMillicents).toBeGreaterThan(0);
    expect(meal?.lockedReason).toBeNull();

    const placed = jsonBody<{ id: string }>(await placeByStaff(MEAL).expect(201));
    const line = await ctx.prisma.orderLine.findFirstOrThrow({ where: { orderId: placed.id } });
    expect(line).toMatchObject({ sku: MEAL, madeToOrder: false });
    expect(await myShelf()).not.toContain(MEAL);
  });

  /** Régression du plan (vitruve) : ce devis applique les règles de l'équipe à un CLIENT. */
  it("🔴 le devis d'une demande de modification du client ne le nomme pas", async () => {
    await setAccess("staff_only").expect(204);
    const placed = jsonBody<{ id: string }>(await placeByStaff(OPEN).expect(201));

    const asked = await member()
      .post(`/orders/${placed.id}/revisions/change-request-quote`)
      .send({
        ...content(OPEN),
        expectedRevision: 0,
        lines: [
          { sku: OPEN, quantity: 2 },
          { sku: MEAL, quantity: 1 },
        ],
      });
    expect(asked.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(asked.body)).not.toContain("Baguette");
  });

  it("la route publique des options ne cite pas sa référence", async () => {
    const groups = [
      {
        id: "og",
        name: "Cuisson",
        choices: [{ key: "done", label: "bien cuit", audience: "both" }],
      },
    ];
    await ctx.prisma.catalogItemOptionGroups.createMany({
      data: [MEAL, OPEN].map((sku) => ({
        sku,
        productId: `prd_${sku}`,
        receivedAt: new Date(0),
        groups,
      })),
    });
    await setAccess("staff_only").expect(204);

    const view = jsonBody<ShopOptionGroupsView>(
      await request(ctx.app.getHttpServer()).get("/shop/catalogue/options").expect(200),
    );
    expect(view.items.map((item) => item.sku)).toEqual([OPEN]);
  });
});

describe("« Certains clients » et « Tout le monde »", () => {
  it("sans compte choisi, personne ; avec le sien, lui", async () => {
    await setAccess("selected_accounts").expect(204);
    expect(await myShelf()).not.toContain(MEAL);

    await staff().put(`/admin/catalog/${MEAL}/reservations/${companyId}`).expect(204);
    expect(await myShelf()).toContain(MEAL);
    expect(await shelfSkus("/shop/catalogue")).not.toContain(MEAL);
  });

  it("« Tout le monde » l'emporte sur la case du référentiel, et garde les comptes choisis", async () => {
    await markCustomRecipe(ctx, MEAL);
    const other = (await createCompany(ctx.prisma, { enseigne: "Voisine" })).id;
    await staff().put(`/admin/catalog/${MEAL}/reservations/${other}`).expect(204);
    expect(await myShelf()).not.toContain(MEAL);

    await setAccess("everyone").expect(204);
    expect(await myShelf()).toContain(MEAL);
    expect(await shelfSkus("/shop/catalogue")).toContain(MEAL);

    await setAccess("selected_accounts").expect(204);
    expect(await myShelf()).not.toContain(MEAL);
    expect(await ctx.prisma.catalogItemReservation.count({ where: { sku: MEAL } })).toBe(1);
  });

  it("réserver un article ouvert à tous est refusé, avec le geste de sortie", async () => {
    await setAccess("everyone").expect(204);

    const refused = await staff()
      .put(`/admin/catalog/${MEAL}/reservations/${companyId}`)
      .expect(409);
    expect(jsonBody<{ code: string }>(refused).code).toBe(
      "catalog.reservation.not_selected_accounts",
    );
  });

  it("masquer puis remontrer l'article garde son accès", async () => {
    await setAccess("staff_only").expect(204);
    for (const hidden of [true, false]) {
      await staff()
        .put(`/admin/catalog/${MEAL}/masking`)
        .send({ audience: "pro", hidden })
        .expect(204);
    }
    expect(await myShelf()).not.toContain(MEAL);
  });

  it("refuse de valider en silence une déclinaison détachée d'un article restreint", async () => {
    await setAccess("staff_only").expect(204);
    await ctx.prisma.catalogItem.update({
      where: { sku: OPEN },
      data: { detachedFromVariantSku: MEAL, proReviewPending: true },
    });
    const approve = () =>
      staff()
        .post("/admin/catalog/review/approve")
        .send({ skus: [OPEN], audiences: ["pro"] });

    const refused = await approve().expect(409);
    expect(jsonBody<{ code: string }>(refused).code).toBe(
      "catalog.review.detached_from_restricted",
    );
    await setAccess("everyone", OPEN).expect(204);
    await approve().expect(204);
  });
});
