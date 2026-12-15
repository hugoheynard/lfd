/**
 * E2E : **une facture ne part pas sur un bon qui a changé depuis sa
 * préparation** (`liveGroupUnderLock`), le pointage ÉTEINT : rien d'autre ne
 * retient alors la facture.
 *
 * La barrière est l'enveloppe du verrou des lignes `orders`
 * (`account.beforeRowsLock`) : la revue entière — proposée, validée — passe
 * entre la lecture de l'émission et son verrou.
 */
import { CommandBus } from "@nestjs/cqrs";

import { MarkOrderFulfilledCommand } from "../src/lafoliecoffee/orders/application/commands/mark-order-fulfilled.command.js";
import { CROISSANT } from "./delivered-correction-scene.js";
import { E2E_STAFF_ID, type E2eContext } from "./e2e-harness.js";
import { gestureReviewed, gestureTeam } from "./gesture-team-scene.js";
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

/** Deux commandes du même client, remises avant la clôture : celle qu'on corrige, et sa voisine (sauf `alone`). */
async function scene({ alone = false } = {}) {
  const entityId = await entity();
  const who = await payer(entityId);
  const served = async (daysBefore: number) => {
    const servedAt = new Date(account.closesAt.getTime() - daysBefore * DAY_MS);
    const order = await placeServedOrder(ctx, {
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
      .execute(new MarkOrderFulfilledCommand(order.orderNumber, E2E_STAFF_ID, servedAt, "scan"));
    return order;
  };
  const origin = await served(3);
  const neighbour = alone ? origin : await served(2);
  await ctx.drain();
  return { entityId, origin, neighbour, members: await gestureTeam(ctx) };
}

/** Un geste sur les croissants : la moitié offerte, ou tous à moitié prix — le même total. */
const HALF_OFFERED = { sku: CROISSANT, quantity: 5, mode: "offered", reasonCode: "goodwill" };
const ALL_HALVED = {
  sku: CROISSANT,
  quantity: 10,
  mode: "percent",
  value: 5_000,
  reasonCode: "goodwill",
};

async function billableTotalOf(orderId: string): Promise<number | null> {
  const order = await ctx.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  return order.billableTotalCents;
}

/** Le bon corrigé n'est sur aucune facture : il attend, dans l'assiette de la prochaine. */
async function expectOnlyNeighbour(originId: string, neighbourId: string): Promise<void> {
  expect(account.beforeRowsLock).toBeNull();
  expect(await invoicedOrderIds()).toEqual([neighbourId]);
  const invoice = await ctx.prisma.invoice.findFirstOrThrow();
  expect(invoice.totalTtcCents).toBe(await billableTotalOf(neighbourId));
  expect(await ctx.prisma.order.findUniqueOrThrow({ where: { id: originId } })).toMatchObject({
    status: "fulfilled",
  });
}

describe("un bon corrigé entre la préparation et le verrou", () => {
  it("🔴 un livré corrigé : la facture part sans lui, aucun ancien montant", async () => {
    const { entityId, origin, neighbour, members } = await scene();
    account.beforeRowsLock = async () => {
      await gestureReviewed(ctx, members, origin.id, {
        corrections: [{ sku: CROISSANT, delivered: 6 }],
      });
    };

    await issueRequest(entityId).expect(200);

    await expectOnlyNeighbour(origin.id, neighbour.id);
  });

  it("🔴 un geste ramené : rien ne part, puis tout part sur le bon, une seule fois", async () => {
    const { entityId, origin, members } = await scene({ alone: true });
    const supplement = await legacyGestureOrder(ctx, origin.id, members, { quantity: 10 });
    account.beforeRowsLock = async () => {
      await gestureReviewed(ctx, members, origin.id, { movedGestureOrders: [supplement.id] });
    };

    await issueRequest(entityId).expect(200);

    expect(account.beforeRowsLock).toBeNull();
    expect(await invoicedOrderIds()).toEqual([]);

    await issueRequest(entityId).expect(200);

    expect(await invoicedOrderIds()).toEqual([origin.id]);
    const invoice = await ctx.prisma.invoice.findFirstOrThrow();
    expect(invoice.totalTtcCents).toBe(await billableTotalOf(origin.id));
  });

  it("🔴 même total, contenu différent : le bon sort aussi", async () => {
    const { entityId, origin, neighbour, members } = await scene();
    await gestureReviewed(ctx, members, origin.id, { noteGestures: [HALF_OFFERED] });
    const before = await billableTotalOf(origin.id);
    account.beforeRowsLock = async () => {
      await gestureReviewed(ctx, members, origin.id, { noteGestures: [ALL_HALVED] });
    };

    await issueRequest(entityId).expect(200);

    expect(await billableTotalOf(origin.id)).toBe(before);
    await expectOnlyNeighbour(origin.id, neighbour.id);
  });

  it("rien n'a bougé : les deux commandes sont sur la facture", async () => {
    const { entityId, origin, neighbour } = await scene();

    await issueRequest(entityId).expect(200);

    expect(await invoicedOrderIds()).toEqual([origin.id, neighbour.id].sort());
  });
});
