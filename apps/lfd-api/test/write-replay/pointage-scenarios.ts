import { CommandBus } from "@nestjs/cqrs";

import { MarkOrderFulfilledCommand } from "../../src/lafoliecoffee/orders/application/commands/mark-order-fulfilled.command.js";
import { CROISSANT } from "../delivered-correction-scene.js";
import { E2E_STAFF_ID, type E2eContext } from "../e2e-harness.js";
import { inHouseBuyer, inLastClosedMonth, lastClosedMonth } from "../in-house-recap-scene.js";
import { placeServedOrder } from "../served-order.js";
import { freshIntent, INTENT_KEY } from "../intent-key.js";
import { invoicedPayer } from "../collection-returns-scene.js";
import { routeKey, STAFF, staffOf, type ReplayWorld, type ScenarioSet } from "./scenario.js";
import { closedMonth, completeEntity } from "./seeds.js";

const CONTROLLER =
  "lafoliecoffee/accounting/adjustments/http/admin-accounting-pointage.controller.ts";
const CLOSURES = "/admin/accounting/adjustments/closures";
const IN_HOUSE_CONTROLLER =
  "lafoliecoffee/accounting/adjustments/http/admin-in-house-pointage.controller.ts";
const HOUR_MS = 60 * 60 * 1000;

/**
 * Une commande interne d'un restaurant, servie puis remise dans le dernier
 * mois clos : une commande que le pointage des restaurants peut pointer.
 */
async function handedOverInHouseOrder(world: ReplayWorld): Promise<{
  readonly companyId: string;
  readonly orderId: string;
}> {
  const resto = await inHouseBuyer(world.ctx, "auth0|replay-resto");
  const servedAt = new Date(inLastClosedMonth(6));
  const order = await placeServedOrder(world.ctx, {
    buyerUserId: resto.buyerId,
    companyId: resto.companyId,
    servedAt,
    lines: [{ sku: CROISSANT, quantity: 4 }],
  });
  await world.ctx.app
    .get(CommandBus)
    .execute(
      new MarkOrderFulfilledCommand(
        order.orderNumber,
        E2E_STAFF_ID,
        new Date(servedAt.getTime() + 2 * HOUR_MS),
        "scan",
      ),
    );
  await world.ctx.drain();
  return { companyId: resto.companyId, orderId: order.id };
}

/** Un payeur au compte et son bon du mois clos, servi et soldé : un bon à pointer. */
async function servedBill(world: ReplayWorld): Promise<{
  readonly closesAt: Date;
  readonly payerId: string;
  readonly orderId: string;
}> {
  const closesAt = await closedMonth(world);
  const entityId = await completeEntity(world.ctx);
  const payerId = await invoicedPayer(world.ctx, staffOf(world.ctx), entityId, closesAt);
  const order = await world.ctx.prisma.order.findFirstOrThrow({
    where: { companyId: payerId },
    select: { id: true },
  });
  return { closesAt, payerId, orderId: order.id };
}

function pointagePath(closesAt: Date, payerId: string): string {
  return `${CLOSURES}/${closesAt.toISOString()}/companies/${payerId}/pointage`;
}

/** Le bon pointé par la route, avec une clé à lui : le dépointage a un pointage vivant. */
async function pointed(ctx: E2eContext, closesAt: Date, payerId: string, orderId: string) {
  await ctx
    .asSub(STAFF)
    .post(pointagePath(closesAt, payerId))
    .set(INTENT_KEY, freshIntent())
    .send({ orderIds: [orderId], note: "vu au téléphone" })
    .expect(204);
}

/**
 * Le pointage avant facture (`le-pointage-et-les-rattrapages.md`) : pointer,
 * dépointer — et le pointage des commandes d'un restaurant.
 */
export const POINTAGE_SCENARIOS: ScenarioSet = {
  // Pointer : le rejeu ne repointe rien, ne rejournalise rien.
  [routeKey(CONTROLLER, "point")]: async (world) => {
    const { closesAt, payerId, orderId } = await servedBill(world);
    return {
      sub: STAFF,
      path: pointagePath(closesAt, payerId),
      body: { orderIds: [orderId], note: "vu au téléphone" },
    };
  },

  // Pointer les commandes d'un restaurant : le rejeu ne repointe rien.
  [routeKey(IN_HOUSE_CONTROLLER, "point")]: async (world) => {
    const { companyId, orderId } = await handedOverInHouseOrder(world);
    return {
      sub: STAFF,
      path: `/admin/accounting/adjustments/in-house/${lastClosedMonth().key}/restaurants/${companyId}/pointage`,
      body: { orderIds: [orderId], note: "vu au récapitulatif" },
    };
  },

  // Dépointer : le rejeu ne retire rien une seconde fois.
  [routeKey(CONTROLLER, "retract")]: async (world) => {
    const { closesAt, payerId, orderId } = await servedBill(world);
    await pointed(world.ctx, closesAt, payerId, orderId);
    return {
      sub: STAFF,
      path: `/admin/accounting/adjustments/orders/${orderId}/pointage/retraction`,
    };
  },
};
