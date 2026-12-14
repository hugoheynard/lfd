import type { AdminPlacedOrderResponse } from "@lfd/contracts";

import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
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
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/**
 * E2E — **le multiple d'une ligne gardée en révision**
 * (`documentation/catalogue/plan-multiple-de-commande.md`, Q5, Q7).
 *
 * Ce que seul ce niveau prouve : le multiple relu pour une ligne gardée dont
 * la quantité change est celui que `catalog_items` porte AUJOURD'HUI pour la
 * clientèle de la commande, et l'équipe qui modifie y est tenue. La commande
 * est passée sans multiple ; le multiple est posé ensuite.
 */

const BUYER = "auth0|acheteur-revision-multiple";
const DAY = serviceDay(7);
const PRO_MULTIPLE = 4;
const ORDERED = 10;
const OFF_MULTIPLE = "orders.line.quantity_off_multiple";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);

function content(pickupId: string, lines: readonly object[]): Record<string, unknown> {
  return {
    requestedDeliveryDate: DAY,
    fulfillmentMethod: "pickup",
    pickupAddressId: pickupId,
    requestedWindow: { start: "07:00", end: "08:00" },
    note: "",
    lines,
  };
}

/** Une commande pro au compte de 10 croissants, saisie AVANT tout multiple. */
async function placed(): Promise<{ readonly orderId: string; readonly pickupId: string }> {
  const pickupId = await pickupSite(ctx.prisma);
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const user = await createUser(ctx.prisma, { auth0Sub: BUYER });
  await attachTo(ctx.prisma, user.id, company.id, CustomerRole.owner);
  const order = jsonBody<AdminPlacedOrderResponse>(
    await staff()
      .post("/admin/orders")
      .set(INTENT_KEY, freshIntent())
      .send({
        companyId: company.id,
        buyerUserId: user.id,
        settlement: "account",
        ...content(pickupId, [{ sku: "VIE-001-1", quantity: ORDERED }]),
      })
      .expect(201),
  );
  await ctx.prisma.catalogItem.update({
    where: { sku: "VIE-001-1" },
    data: { proOrderMultiple: PRO_MULTIPLE },
  });
  return { orderId: order.id, pickupId };
}

function revise(orderId: string, pickupId: string, lines: readonly object[]) {
  return staff()
    .post(`/admin/orders/${orderId}/revisions`)
    .send({ expectedRevision: 0, ...content(pickupId, lines) });
}

async function croissants(orderId: string): Promise<number | undefined> {
  const line = await ctx.prisma.orderLine.findFirst({
    where: { orderId, sku: "VIE-001-1" },
    select: { quantity: true },
  });
  return line?.quantity;
}

describe("POST /admin/orders/:id/revisions — le multiple d'une ligne gardée", () => {
  it("🔴 une ligne gardée changée hors du multiple : 409, la commande reste intacte", async () => {
    const { orderId, pickupId } = await placed();

    const response = await revise(orderId, pickupId, [{ sku: "VIE-001-1", quantity: 7 }]);

    expect(response.status).toBe(409);
    expect(jsonBody<{ code: string }>(response).code).toBe(OFF_MULTIPLE);
    expect(await croissants(orderId)).toBe(ORDERED);
  });

  it("une ligne gardée changée sur le multiple : la révision passe", async () => {
    const { orderId, pickupId } = await placed();

    await revise(orderId, pickupId, [{ sku: "VIE-001-1", quantity: 12 }]).expect(200);

    expect(await croissants(orderId)).toBe(12);
  });

  it("une ligne gardée inchangée hors du multiple posé après coup : les autres lignes se révisent", async () => {
    const { orderId, pickupId } = await placed();

    await revise(orderId, pickupId, [
      { sku: "VIE-001-1", quantity: ORDERED },
      { sku: "VIE-002-1", quantity: 1 },
    ]).expect(200);

    expect(await croissants(orderId)).toBe(ORDERED);
  });
});
