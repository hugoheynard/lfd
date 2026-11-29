/**
 * **L'annulation constatée, par son port** (`plan-pointage-avant-facture.md`,
 * § 29 « Tests de V1 », révisés par le § 30 et par la règle du jour décidée
 * avec Hugo le 2026-11-29).
 *
 * Ce que seul le vrai Postgres prouve : l'écriture conditionnée qui laisse
 * franchir `ready` sous `observed`, les CHECK de la cause et de la commande
 * gardée, la feuille fermée qui sort, la réserve rendue ou mise de côté selon
 * le jour, la ligne d'encaissement fermée, la demande de remboursement, le
 * silence, et les refus qui n'écrivent rien.
 */
import { addDays } from "@lfd/contracts";

import { OrderStatus } from "../src/platform/database/client/client.js";
import { ObservedSeenChangedError } from "../src/lafoliecoffee/orders/cancellation/domain/errors/observed-cancellation-errors.js";
import type { E2eContext } from "./e2e-harness.js";
import { createUser } from "./factories.js";
import { pickupSite, placeOrder } from "./order-factory.js";
import { settleCardPayments } from "./card-payments.js";
import { forgetCustomer, seedDelivery } from "./delivery-rounds-scene.js";
import {
  bagLines,
  closeOrder,
  closePlan,
  CROISSANT,
  markLine,
  relayGate,
  SERVICE_DAY,
  sheetOf,
} from "./production-day-fixture.js";
import {
  bootAfterPlanScene,
  croissantStock,
  packingRowOf,
  personalPickup,
} from "./order-cancel-after-plan-scene.js";
import {
  cancellationRowOf,
  closeObserved,
  observeAndClose,
  previewObserved,
} from "./order-observed-cancellation-scene.js";

let ctx: E2eContext;
let issued: string[];

beforeAll(async () => {
  ({ ctx, issued } = await bootAfterPlanScene());
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  relayGate.open = true;
  await ctx.reset();
  forgetCustomer();
});

/** Le lendemain du jour de service, 10 h à Paris : une validation faite après coup. */
const DAY_AFTER = new Date(`${addDays(SERVICE_DAY, 1)}T09:00:00.000Z`);

/** Une commande de retrait payée par carte, inscrite, colisée et déclarée prête. */
async function readyPickup(
  quantity = 3,
): Promise<{ readonly id: string; readonly reference: string }> {
  const order = await personalPickup(ctx, issued, quantity);
  await closePlan(ctx);
  await ctx.drain();
  expect(await markLine(ctx)).toBe(204);
  await ctx.drain();
  expect(await bagLines(ctx, await sheetOf(ctx, order.reference))).toBe(204);
  expect(await closeOrder(ctx, order.id)).toBe(204);
  await ctx.drain();
  expect((await cancellationRowOf(ctx, order.id)).status).toBe(OrderStatus.ready);
  return order;
}

const cancelledMails = (): Promise<number> =>
  ctx.prisma.mailRequest.count({ where: { template: "customer.order-cancelled" } });

const missingCroissants = async (): Promise<number> =>
  (
    await ctx.prisma.packingStock.findUniqueOrThrow({
      where: { serviceDay_sku: { serviceDay: SERVICE_DAY, sku: CROISSANT } },
      select: { missing: true },
    })
  ).missing;

describe("une commande de retrait PRÊTE, client absent", () => {
  it("annulée, la cause écrite, aucun e-mail, la feuille sort et la réserve est rendue (jour à venir)", async () => {
    const order = await readyPickup(3);
    expect((await croissantStock(ctx))?.packed).toBe(3);

    const preview = await observeAndClose(ctx, order.id, "customer_absent");
    await ctx.drain();

    expect(preview).toMatchObject({
      kind: "closable",
      workshop: { workshopStage: "packed" },
      goods: "returned_to_stock",
    });
    expect(await cancellationRowOf(ctx, order.id)).toMatchObject({
      status: OrderStatus.cancelled,
      cancelledByKind: "staff",
      cancellationObservedCause: "customer_absent",
      cancellationKeptOrderId: null,
    });
    expect(await cancelledMails()).toBe(0);
    const row = await packingRowOf(ctx, order.id);
    expect(row?.withdrawnAt).not.toBeNull();
    expect(row?.packedAt).toBeNull();
    expect(row?.containers.every((container) => container.voidedAt !== null)).toBe(true);
    expect((await croissantStock(ctx))?.packed).toBe(0);
    expect(await missingCroissants()).toBe(0);
    // Payée par carte : la demande de remboursement est écrite dans la transaction (C4).
    expect(
      await ctx.prisma.cardRefundRequest.count({
        where: { payment: { subjectType: "order", subjectId: order.id } },
      }),
    ).toBe(1);
  });

  it("le journal dit la cause, et la feuille sortie `undelivered` avec ses lignes rendues", async () => {
    const order = await readyPickup(3);

    await observeAndClose(ctx, order.id, "customer_absent");
    await ctx.drain();

    const cancelled = await ctx.prisma.activityEvent.findFirstOrThrow({
      where: { type: "order.cancelled" },
      select: { payload: true },
    });
    expect(cancelled.payload).toMatchObject({
      observedCause: "customer_absent",
      stageApplied: "ready",
    });
    const withdrawn = await ctx.prisma.activityEvent.findFirstOrThrow({
      where: { type: "packing_sheet.withdrawn", subjectId: order.id },
      select: { payload: true },
    });
    expect(withdrawn.payload).toMatchObject({
      undelivered: true,
      released: [{ sku: CROISSANT, quantity: 3 }],
    });
  });

  it("validée le lendemain du jour de service : la marchandise est mise de côté, rien n'est rendu", async () => {
    const order = await readyPickup(3);

    const preview = await observeAndClose(ctx, order.id, "not_delivered_by_us", {
      now: DAY_AFTER,
    });

    expect(preview).toMatchObject({ goods: "set_aside" });
    expect((await croissantStock(ctx))?.packed).toBe(0);
    expect(await missingCroissants()).toBe(3);
    expect((await cancellationRowOf(ctx, order.id)).cancellationObservedCause).toBe(
      "not_delivered_by_us",
    );
  });

  it("« Prévenir le client » coché : le courriel est demandé", async () => {
    const order = await readyPickup(2);

    await observeAndClose(ctx, order.id, "not_delivered_by_us", { notifyCustomer: true });
    await ctx.drain();

    expect(await cancelledMails()).toBe(1);
  });

  it("un rejeu de la même intention rend le résultat scellé, sans rien refaire", async () => {
    const order = await readyPickup(2);
    const preview = await previewObserved(ctx, order.id, "customer_absent");
    if (preview.kind !== "closable") {
      throw new Error(preview.message);
    }
    const gesture = {
      orderId: order.id,
      cause: "customer_absent" as const,
      keptOrderId: null,
      notifyCustomer: false,
      seen: preview.outcome.seen,
      intent: { actorId: "proposal:e2e", key: "proposal:e2e" },
    };

    await closeObserved(ctx, gesture);
    await closeObserved(ctx, gesture);

    expect(
      await ctx.prisma.cardRefundRequest.count({
        where: { payment: { subjectType: "order", subjectId: order.id } },
      }),
    ).toBe(1);
  });

  it("`seen` différent : refus nommé, rien n'est écrit", async () => {
    const order = await readyPickup(2);
    const preview = await previewObserved(ctx, order.id, "customer_absent");
    if (preview.kind !== "closable") {
      throw new Error(preview.message);
    }

    const refusal = await closeObserved(ctx, {
      orderId: order.id,
      cause: "customer_absent",
      keptOrderId: null,
      notifyCustomer: false,
      seen: { ...preview.outcome.seen, totalCents: preview.outcome.seen.totalCents + 1 },
    }).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ObservedSeenChangedError);
    expect((await cancellationRowOf(ctx, order.id)).status).toBe(OrderStatus.ready);
    expect((await packingRowOf(ctx, order.id))?.withdrawnAt).toBeNull();
  });
});

describe("au compte, une livraison inscrite", () => {
  it("annulée : la ligne d'encaissement est fermée, la feuille sort", async () => {
    const order = await seedDelivery(ctx, SERVICE_DAY);
    await closePlan(ctx);
    await ctx.drain();
    expect((await cancellationRowOf(ctx, order.id)).status).toBe(OrderStatus.confirmed);

    const preview = await observeAndClose(ctx, order.id, "not_delivered_by_us");

    expect(preview).toMatchObject({
      workshop: { workshopStage: "produced" },
      outcome: { closesCollection: true, seen: { regime: "account" } },
    });
    expect((await cancellationRowOf(ctx, order.id)).status).toBe(OrderStatus.cancelled);
    const collection = await ctx.prisma.orderCollection.findUnique({
      where: { orderId: order.id },
    });
    expect(collection?.state ?? "absent").toBe("cancelled");
    expect((await packingRowOf(ctx, order.id))?.withdrawnAt).not.toBeNull();
  });
});

describe("le doublon", () => {
  it("même payeur : annulé en nommant la commande gardée", async () => {
    const kept = await personalPickup(ctx, issued, 2);
    const duplicate = await personalPickup(ctx, issued, 2);

    await observeAndClose(ctx, duplicate.id, "duplicate", { keptOrderId: kept.id });

    expect(await cancellationRowOf(ctx, duplicate.id)).toMatchObject({
      status: OrderStatus.cancelled,
      cancellationObservedCause: "duplicate",
      cancellationKeptOrderId: kept.id,
    });
    // Le doublon croisé : la gardée ne s'annule pas comme doublon de l'annulée.
    await expect(
      previewObserved(ctx, kept.id, "duplicate", { keptOrderId: duplicate.id }),
    ).resolves.toMatchObject({ kind: "refused", code: "orders.observed_cancel.duplicate_crossed" });
  });

  it("un autre payeur : refus nommé, rien n'est écrit", async () => {
    const kept = await personalPickup(ctx, issued, 2);
    const stranger = await createUser(ctx.prisma, { auth0Sub: "auth0|stranger" });
    const other = await placeOrder(ctx, {
      buyerUserId: stranger.id,
      forDay: SERVICE_DAY,
      fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
      lines: [{ sku: CROISSANT, quantity: 2 }],
    });
    await settleCardPayments(ctx, issued);

    await expect(
      previewObserved(ctx, other.id, "duplicate", { keptOrderId: kept.id }),
    ).resolves.toMatchObject({
      kind: "refused",
      code: "orders.observed_cancel.duplicate_other_payer",
    });
    // Le geste, avec le `seen` juste : c'est la garde, sous les deux verrous, qui refuse.
    const seenOf = await previewObserved(ctx, other.id, "customer_absent");
    if (seenOf.kind !== "closable") {
      throw new Error(seenOf.message);
    }
    const refusal = await closeObserved(ctx, {
      orderId: other.id,
      cause: "duplicate",
      keptOrderId: kept.id,
      notifyCustomer: false,
      seen: seenOf.outcome.seen,
    }).catch((error: unknown) => error);

    expect(refusal).toMatchObject({ code: "orders.observed_cancel.duplicate_other_payer" });
    expect((await cancellationRowOf(ctx, other.id)).status).not.toBe(OrderStatus.cancelled);
  });
});
