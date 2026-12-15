/**
 * E2E : **la reprise d'un geste contre la facture du mois**
 * (`documentation/comptabilite/facturation/plan-geste-sur-le-bon.md`, § 4.2) —
 * une facture PRÉPARÉE avant la reprise et verrouillée après ne porte pas le
 * complément.
 *
 * La barrière est l'enveloppe du verrou des lignes `orders`
 * (`account.beforeRowsLock`) : la reprise entière — proposée, validée — passe
 * entre la lecture de l'émission et son verrou. Le pointage retient la facture,
 * comme en production : la reprise fait tomber celui de l'origine, dont le
 * contenu a changé, et l'origine est retenue avec lui.
 */
import { MarkOrderFulfilledCommand } from "../src/lafoliecoffee/orders/application/commands/mark-order-fulfilled.command.js";
import { CommandBus } from "@nestjs/cqrs";

import { CROISSANT, BASE } from "./delivered-correction-scene.js";
import { E2E_STAFF_ID, type E2eContext } from "./e2e-harness.js";
import { gestureReviewed, gestureTeam } from "./gesture-team-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { legacyGestureOrder } from "./legacy-gesture-order-scene.js";
import {
  account,
  bootAccountScene,
  DAY_MS,
  entity,
  invoicedOrderIds,
  issueRequest,
  payer,
  resetAccountScene,
  staff,
} from "./order-account-cancel-scene.js";
import { placeServedOrder } from "./served-order.js";
import { PAIN_AU_CHOCOLAT } from "./substitution-scene.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootAccountScene();
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await resetAccountScene();
});

/** Une commande remise deux jours avant la clôture, et son complément d'hier. */
async function scene() {
  const entityId = await entity();
  const who = await payer(entityId);
  const servedAt = new Date(account.closesAt.getTime() - 2 * DAY_MS);
  const origin = await placeServedOrder(ctx, {
    buyerUserId: who.ownerId,
    companyId: who.companyId,
    servedAt,
    lines: [
      { sku: CROISSANT, quantity: 10 },
      { sku: PAIN_AU_CHOCOLAT, quantity: 4 },
    ],
  });
  await ctx.app
    .get(CommandBus)
    .execute(new MarkOrderFulfilledCommand(origin.orderNumber, E2E_STAFF_ID, servedAt, "scan"));
  await ctx.drain();
  const members = await gestureTeam(ctx);
  const supplement = await legacyGestureOrder(ctx, origin.id, members, { quantity: 10 });
  return { entityId, who, origin, members, supplement };
}

async function holdAndPoint(companyId: string, orderIds: readonly string[]): Promise<void> {
  await ctx.prisma.orderPointageHold.create({
    data: {
      id: "pointage",
      holds: true,
      enabledFrom: account.startsAt,
      updatedAt: account.startsAt,
    },
  });
  await staff()
    .post(`${BASE}/closures/${account.closesAt.toISOString()}/companies/${companyId}/pointage`)
    .set(INTENT_KEY, freshIntent())
    .send({ orderIds, note: "vu" })
    .expect(204);
}

describe("reprise × facture du mois", () => {
  it("sans reprise, la facture porte les deux commandes", async () => {
    const { entityId, who, origin, supplement } = await scene();
    await holdAndPoint(who.companyId, [origin.id, supplement.id]);

    await issueRequest(entityId).expect(200);

    expect(await invoicedOrderIds()).toEqual([origin.id, supplement.id].sort());
  });

  it("🔴 préparée avant la reprise, verrouillée après : ni le complément, ni le bon d'avant", async () => {
    const { entityId, who, origin, members, supplement } = await scene();
    await holdAndPoint(who.companyId, [origin.id, supplement.id]);
    account.beforeRowsLock = async () => {
      await gestureReviewed(ctx, members, origin.id, { movedGestureOrders: [supplement.id] });
    };

    await issueRequest(entityId).expect(200);

    expect(account.beforeRowsLock).toBeNull();
    expect(
      (await ctx.prisma.order.findUniqueOrThrow({ where: { id: supplement.id } })).status,
    ).toBe("cancelled");
    // L'origine attend son nouveau pointage : elle se facturera avec ses gestes, une fois.
    expect(await invoicedOrderIds()).toEqual([]);

    await staff()
      .post(
        `${BASE}/closures/${account.closesAt.toISOString()}/companies/${who.companyId}/pointage`,
      )
      .set(INTENT_KEY, freshIntent())
      .send({ orderIds: [origin.id], note: "vu" })
      .expect(204);
    await issueRequest(entityId).expect(200);
    expect(await invoicedOrderIds()).toEqual([origin.id]);
    const { billableTotalCents } = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: origin.id },
    });
    const invoice = await ctx.prisma.invoice.findFirstOrThrow();
    expect(invoice.totalTtcCents).toBe(billableTotalCents);
  });
});
