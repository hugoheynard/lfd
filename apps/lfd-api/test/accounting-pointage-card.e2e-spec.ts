/**
 * E2E — **la facture carte ne lit pas le pointage**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 16, « Ce qui ne change pas », et § 28).
 *
 * Le réglage « Le pointage retient la facture » allumé depuis dix jours, une
 * commande carte pro remise et payée, jamais pointée : sa facture acquittée
 * part quand même, par les abonnés `issue-card-invoice-on-*` et la vraie boîte
 * d'envoi. La retenir laisserait un client qui a payé sans facture.
 *
 * Aucune date absolue : la commande est passée hier, remise aujourd'hui.
 */
import { CommandBus } from "@nestjs/cqrs";

import { MarkOrderFulfilledCommand } from "../src/lafoliecoffee/orders/application/commands/mark-order-fulfilled.command.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { OutboxRelay } from "../src/platform/outbox/outbox-relay.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { cardPaid } from "./card-payments.js";
import { setUpEntity } from "./collection-returns-scene.js";
import { bootstrapE2e, daysAgo, type E2eContext } from "./e2e-harness.js";
import { addBillingAddress, attachTo, createCompany, createUser } from "./factories.js";
import { cardGatewayDouble, pickupSite, placeOrder } from "./order-factory.js";

const STAFF = "staff-e2e";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      {
        token: AdminTokenVerifier,
        value: { verify: () => Promise.resolve({ subject: STAFF, scopes: [] }) },
      },
      { token: CardProviders, value: cardGatewayDouble("pi_pointage") },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(STAFF);

async function settle(): Promise<void> {
  const relay = ctx.app.get(OutboxRelay);
  for (let round = 0; round < 4; round += 1) {
    await relay.sweep();
    await ctx.drain();
  }
}

describe("la facture carte et le pointage", () => {
  it("une commande carte remise et payée, jamais pointée : sa facture acquittée part", async () => {
    await setUpEntity(staff);
    const enabledFrom = new Date(daysAgo(10));
    await ctx.prisma.orderPointageHold.create({
      data: { id: "pointage", holds: true, enabledFrom, updatedAt: enabledFrom },
    });
    const company = await createCompany(ctx.prisma, { raisonSociale: "Boulangerie Carte" });
    await addBillingAddress(ctx.prisma, company.id);
    await ctx.prisma.company.update({
      where: { id: company.id },
      data: { vatNumber: "FR40303265045" },
    });
    const owner = await createUser(ctx.prisma, { auth0Sub: "pointage-carte-owner" });
    await attachTo(ctx.prisma, owner.id, company.id, CustomerRole.owner);
    const order = await placeOrder(ctx, {
      buyerUserId: owner.id,
      companyId: company.id,
      settlement: "card",
      placedAt: new Date(daysAgo(1)),
      fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    });

    await ctx.app
      .get(CommandBus)
      .execute(
        new MarkOrderFulfilledCommand(order.orderNumber, STAFF, new Date(daysAgo(0)), "manual"),
      );
    await settle();
    await cardPaid(ctx, order.paymentIntentId ?? "");
    await settle();

    const invoices = await ctx.prisma.invoice.findMany({
      where: { orders: { some: { orderId: order.id } } },
    });
    expect(invoices).toHaveLength(1);
    expect(await ctx.prisma.orderPointage.count()).toBe(0);
  });
});
