/**
 * E2E — **l'état des rattrapages d'une commande**, que sa fiche lit pour offrir
 * ses gestes (`documentation/commandes/back-office/plan-rattrapages-dans-commandes.md`,
 * lot R2).
 *
 * Ce que seul le vrai serveur prouve : la date de réception lue sur la
 * commande remise, le pointage vivant après un pointage réel, un 404 sur une
 * commande inconnue et un 403 sans le droit de lire les rattrapages.
 */
import type { OrderAdjustmentStateView } from "@lfd/contracts";

import {
  closesAt,
  ctx,
  invoicedPayer,
  readerStaff,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { jsonBody } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

useCollectionReturnScene();

const ADJUSTMENTS = "/admin/accounting/adjustments";

async function stateOf(orderId: string): Promise<OrderAdjustmentStateView> {
  return jsonBody<OrderAdjustmentStateView>(
    await staff().get(`${ADJUSTMENTS}/orders/${orderId}/adjustment-state`).expect(200),
  );
}

describe("l'état des rattrapages d'une commande", () => {
  it("dit la date de réception, puis le pointage une fois la commande pointée", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);
    const order = await ctx.prisma.order.findFirstOrThrow({
      where: { companyId: payerId },
      select: { id: true, receivedOn: true },
    });

    const before = await stateOf(order.id);
    expect(before).toMatchObject({
      orderId: order.id,
      pointed: false,
      pendingProposal: null,
      draftGestures: [],
    });
    expect(before.receivedOn).toBe(order.receivedOn?.toISOString().slice(0, 10) ?? null);

    await staff()
      .post(`${ADJUSTMENTS}/closures/${closesAt.toISOString()}/companies/${payerId}/pointage`)
      .set(INTENT_KEY, freshIntent())
      .send({ orderIds: [order.id], note: "" })
      .expect(204);

    expect((await stateOf(order.id)).pointed).toBe(true);
  });

  it("une commande inconnue : 404", async () => {
    await staff().get(`${ADJUSTMENTS}/orders/ord_inconnue/adjustment-state`).expect(404);
  });

  it("sans le droit de lire les rattrapages : 403", async () => {
    await readerStaff(ctx, "compta-lecture", "read");
    await ctx
      .asSub("compta-lecture")
      .get(`${ADJUSTMENTS}/orders/ord_inconnue/adjustment-state`)
      .expect(403);
  });
});
