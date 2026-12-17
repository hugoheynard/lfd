import type { AdminPlacedOrderResponse } from "@lfd/contracts";

import { OrderCarrierFactsReader } from "../src/lafoliecoffee/orders/domain/ports/order-carrier-facts.reader.js";
import { OrderReader } from "../src/lafoliecoffee/orders/domain/ports/order.reader.js";
import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { DayOrdersReader, ServiceDay } from "../src/production/channels/commerce/index.js";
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

/**
 * E2E — **le nom d'un sous-compte sur les bons** (« principal - sous-compte »,
 * décidé par Hugo le 2026-12-17) : la lecture du principal en base, pour le
 * bon du client et le BL (`OrderReader`) comme pour la fiche du fournil
 * (`DayOrdersReader`), et le contact de repli que le BL du transporteur dit.
 */
const DAY = serviceDay(7);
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

async function siteOrder(): Promise<string> {
  const pickupAddressId = await pickupSite(ctx.prisma);
  const principal = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: principal.id },
    data: { enseigne: "Groupe des Cimes" },
  });
  const site = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: site.id },
    data: {
      enseigne: "Chalet Edelweiss",
      parentCompanyId: principal.id,
      grantedTerms: [DeferredTerm.monthly],
    },
  });
  const user = await createUser(ctx.prisma, { auth0Sub: "auth0|sous-compte-papiers" });
  await ctx.prisma.user.update({
    where: { id: user.id },
    data: { firstName: "Léa", lastName: "Martin", phone: "0600000000" },
  });
  await attachTo(ctx.prisma, user.id, site.id, CustomerRole.owner);
  const placed = await ctx
    .asSub(E2E_STAFF_SUB)
    .post("/admin/orders")
    .set(INTENT_KEY, freshIntent())
    .send({
      companyId: site.id,
      buyerUserId: user.id,
      settlement: "account",
      requestedDeliveryDate: DAY,
      fulfillmentMethod: "pickup",
      pickupAddressId,
      requestedWindow: { start: "07:00", end: "08:00" },
      note: "",
      lines: [{ sku: "VIE-001-1", quantity: 4 }],
    })
    .expect(201);
  return jsonBody<AdminPlacedOrderResponse>(placed).id;
}

describe("Les bons d'un sous-compte", () => {
  it("nomment « principal - sous-compte » chez le client comme au fournil", async () => {
    const orderId = await siteOrder();

    const owned = await ctx.app.get(OrderReader).findById(orderId);
    expect(owned?.billedCustomer?.tradeName).toBe("Groupe des Cimes - Chalet Edelweiss");

    const [order] = await ctx.app
      .get<DayOrdersReader>(DayOrdersReader)
      .producibleFor(ServiceDay.of(DAY));
    expect(order?.sheetDetails?.tradeName).toBe("Groupe des Cimes - Chalet Edelweiss");
  });

  it("le livreur lit le détenteur du compte quand la commande n'a pas de contact", async () => {
    const orderId = await siteOrder();

    const facts = await ctx.app.get(OrderCarrierFactsReader).ofOrders([orderId]);
    expect(facts.get(orderId)).toEqual({
      contact: { source: "holder", name: "Léa Martin", phone: "0600000000" },
      crate: null,
    });
  });
});
