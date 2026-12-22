/**
 * E2E — **les commandes d'un restaurant se pointent, à part de la facture**
 * (voir `documentation/comptabilite/facturation/commandes-a-zero-et-offertes.md`,
 * § 8).
 *
 * Ce que seul le vrai serveur prouve :
 * - une interne remise apparaît sous son restaurant, dans le mois de son
 *   service, se pointe et se dépointe (la route commune) ;
 * - un lot qui porte une interne pas remise, ou une commande d'un autre
 *   restaurant, est refusé EN ENTIER : rien n'est pointé ;
 * - une interne pointée ne fait naître ni facture, ni ligne d'encaissement,
 *   ni ligne de lot, et le pointage par clôture la refuse toujours
 *   (« dans aucune facture à venir ») ;
 * - la carte du restaurant porte le total du mois (HT, TVA par taux, TTC),
 *   lu sur la valeur gardée en base.
 *
 * Aucune date absolue : le mois est le dernier mois clos, les services y
 * tombent par `inLastClosedMonth` (relatif à maintenant).
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import type { InHousePointageView } from "@lfd/backoffice-contracts";
import { CommandBus } from "@nestjs/cqrs";

import { MarkOrderFulfilledCommand } from "../src/lafoliecoffee/orders/application/commands/mark-order-fulfilled.command.js";
import { CROISSANT } from "./delivered-correction-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  type E2eContext,
} from "./e2e-harness.js";
import {
  inHouseBuyer,
  inLastClosedMonth,
  lastClosedMonth,
  type InHouseBuyer,
} from "./in-house-recap-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { placeServedOrder, type ServedOrder } from "./served-order.js";

const IN_HOUSE = "/admin/accounting/adjustments/in-house";
const ADJUSTMENTS = "/admin/accounting/adjustments";
const HOUR_MS = 60 * 60 * 1000;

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

function staff() {
  return ctx.asSub(E2E_STAFF_SUB);
}

/** Une interne servie le `offset`-ième jour du mois clos ; remise deux heures après si demandé. */
async function served(
  resto: InHouseBuyer,
  offset: number,
  handedOver: boolean,
): Promise<ServedOrder> {
  const servedAt = new Date(inLastClosedMonth(offset));
  const order = await placeServedOrder(ctx, {
    buyerUserId: resto.buyerId,
    companyId: resto.companyId,
    servedAt,
    lines: [{ sku: CROISSANT, quantity: 4 }],
  });
  if (handedOver) {
    await ctx.app
      .get(CommandBus)
      .execute(
        new MarkOrderFulfilledCommand(
          order.orderNumber,
          E2E_STAFF_ID,
          new Date(servedAt.getTime() + 2 * HOUR_MS),
          "scan",
        ),
      );
    await ctx.drain();
  }
  return order;
}

async function monthView(): Promise<InHousePointageView> {
  return jsonBody<InHousePointageView>(
    await staff().get(IN_HOUSE).query({ month: lastClosedMonth().key }).expect(200),
  );
}

function point(restaurantId: string, orderIds: readonly string[], status = 204) {
  return staff()
    .post(`${IN_HOUSE}/${lastClosedMonth().key}/restaurants/${restaurantId}/pointage`)
    .set(INTENT_KEY, freshIntent())
    .send({ orderIds, note: "vu au récapitulatif" })
    .expect(status);
}

async function noMoneyAnywhere(): Promise<void> {
  expect(await ctx.prisma.invoice.count()).toBe(0);
  expect(await ctx.prisma.invoiceOrder.count()).toBe(0);
  expect(await ctx.prisma.orderCollection.count()).toBe(0);
  expect(await ctx.prisma.collectionBatchLine.count()).toBe(0);
}

describe("le pointage des restaurants", () => {
  it("🔴 une interne remise se pointe sous son restaurant, puis se dépointe", async () => {
    const resto = await inHouseBuyer(ctx, "auth0|resto-pointe");
    const order = await served(resto, 6, true);
    expect(
      await ctx.prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { offerNature: true },
      }),
    ).toEqual({ offerNature: "in_house" });

    const before = await monthView();
    expect(before.restaurants).toEqual([
      expect.objectContaining({ companyId: resto.companyId, toPoint: 1 }),
    ]);
    expect(before.restaurants[0]?.orders).toEqual([
      expect.objectContaining({ orderId: order.id, gaps: [], pointage: null, totalCents: 0 }),
    ]);

    const kept = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { offeredTotalCents: true, offeredVatCents: true },
    });
    const [seen] = before.restaurants[0]?.orders ?? [];
    expect(kept.offeredVatCents).toBeGreaterThan(0);
    expect(seen).toMatchObject({
      offeredValueCents: kept.offeredTotalCents,
      offeredVatCents: kept.offeredVatCents,
    });
    expect(seen?.offeredVatByRate.reduce((sum, share) => sum + share.vatCents, 0)).toBe(
      kept.offeredVatCents,
    );
    expect(before.restaurants[0]?.monthValue).toEqual({
      htCents: (kept.offeredTotalCents ?? 0) - (kept.offeredVatCents ?? 0),
      vatByRate: seen?.offeredVatByRate,
      ttcCents: kept.offeredTotalCents,
    });

    await point(resto.companyId, [order.id]);
    const pointed = await monthView();
    expect(pointed.restaurants[0]?.toPoint).toBe(0);
    expect(pointed.restaurants[0]?.orders[0]?.pointage).toMatchObject({
      pointedByStaffId: E2E_STAFF_ID,
      note: "vu au récapitulatif",
    });
    const fact = await ctx.prisma.activityEvent.findFirstOrThrow({
      where: { type: "in_house_orders.pointed" },
    });
    expect(fact).toMatchObject({ subjectType: "company", subjectId: resto.companyId });

    await staff()
      .post(`${ADJUSTMENTS}/orders/${order.id}/pointage/retraction`)
      .set(INTENT_KEY, freshIntent())
      .expect(204);
    expect((await monthView()).restaurants[0]?.orders[0]?.pointage).toBeNull();
  });

  it("🔴 refuse en entier un lot qui porte une interne pas remise, ou d'un autre restaurant", async () => {
    const resto = await inHouseBuyer(ctx, "auth0|resto-a");
    const other = await inHouseBuyer(ctx, "auth0|resto-b");
    const remitted = await served(resto, 6, true);
    const waiting = await served(resto, 8, false);
    const elsewhere = await served(other, 6, true);

    const notHanded = await point(resto.companyId, [remitted.id, waiting.id], 409);
    expect(jsonBody<{ message: string }>(notHanded).message).toContain(waiting.orderNumber);
    const foreign = await point(resto.companyId, [remitted.id, elsewhere.id], 409);
    expect(jsonBody<{ message: string }>(foreign).message).toContain(
      `${elsewhere.orderNumber} (commande d'un autre restaurant)`,
    );
    expect(await ctx.prisma.orderPointage.count()).toBe(0);

    const view = await monthView();
    expect(view.restaurants.map((r) => r.companyId).sort()).toEqual(
      [resto.companyId, other.companyId].sort(),
    );
    const mine = view.restaurants.find((r) => r.companyId === resto.companyId);
    expect(mine?.orders.find((o) => o.orderId === waiting.id)?.gaps).toEqual(["delivery_unknown"]);
  });

  it("🔴 pointée, une interne ne fait naître aucun argent, et le pointage par clôture la refuse", async () => {
    const resto = await inHouseBuyer(ctx, "auth0|resto-sans-argent");
    const order = await served(resto, 6, true);
    await ctx.prisma.invoicingFloor.create({ data: { id: true, floorAt: new Date(daysAgo(90)) } });

    await point(resto.companyId, [order.id]);
    await noMoneyAnywhere();

    const refused = await staff()
      .post(
        `${ADJUSTMENTS}/closures/${encodeURIComponent(new Date(daysAgo(0)).toISOString())}/companies/${resto.companyId}/pointage`,
      )
      .set(INTENT_KEY, freshIntent())
      .send({ orderIds: [order.id], note: "" })
      .expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toMatch(
      new RegExp(`la commande ${order.id} n'est dans aucune facture à venir`, "u"),
    );
    expect(await ctx.prisma.orderPointage.count()).toBe(1);
    await noMoneyAnywhere();
  });
});
