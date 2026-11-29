import type { E2eContext } from "../e2e-harness.js";
import { freshIntent, INTENT_KEY } from "../intent-key.js";
import { invoicedPayer } from "../collection-returns-scene.js";
import { routeKey, STAFF, staffOf, type ReplayWorld, type ScenarioSet } from "./scenario.js";
import { closedMonth, completeEntity } from "./seeds.js";

const CONTROLLER =
  "lafoliecoffee/accounting/adjustments/http/admin-accounting-pointage.controller.ts";
const CLOSURES = "/admin/accounting/adjustments/closures";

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

/** Le pointage avant facture (`plan-pointage-avant-facture.md`, § 27 et § 28) : pointer, dépointer. */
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
