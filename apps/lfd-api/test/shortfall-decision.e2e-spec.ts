/**
 * **« Décider du départ » — de la fiche commande au bon de livraison et au
 * solde** (lots E6b et E6c1, plan E6 (`documentation/commandes/bon-de-livraison.md`)
 * § 12 à § 14). Sa lecture par la facture et le prélèvement (E6c2) :
 * `billable-amounts.e2e-spec.ts`.
 *
 * Ce que seul le vrai Postgres prouve : la décision et la fiche réduite
 * partent dans la même transaction, l'unicité et les CHECK tiennent, le BL
 * suit les quantités décidées, la commande est soldée à la remise, la
 * réouverture de la journée épargne la commande décidée, et le papier
 * imprimé avant la décision est dit à réimprimer.
 */
import type { AdminOrderView, HandoverQueueView, OrderHandoverView } from "@lfd/contracts";
import type { DeliveryRunSheetView, StaffNote } from "@lfd/backoffice-contracts";

import { OrderPlanRelease } from "../src/lafoliecoffee/orders/domain/ports/order-plan-release.js";
import { PackingListWithdrawal } from "../src/packing/domain/ports/packing-list-withdrawal.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { createUser } from "./factories.js";
import { settleCardPayments } from "./card-payments.js";
import { handOver, pickupSite, placeOrder, type PlacedTestOrder } from "./order-factory.js";
import {
  bootstrapProductionDay,
  closeOrder,
  CROISSANT,
  MEMBER,
  packingOrderPath,
  SERVICE_DAY,
  sheetOf,
  STAFF,
} from "./production-day-fixture.js";
import {
  accountOrder as sceneAccountOrder,
  decide as sceneDecide,
  drawn as sceneDrawn,
  report as sceneReport,
  SCENE_DELIVERY,
  type Drawn,
} from "./shortfall-decision-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

/** Une seconde ligne au catalogue des e2e, que la scène ne met jamais au bac. */
const BAGUETTE = "PAI-001-1";

let ctx: E2eContext;
let issued: string[];

beforeAll(async () => {
  ({ ctx, issued } = await bootstrapProductionDay());
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const accountOrder = (packed: number): Promise<Drawn> => sceneAccountOrder(ctx, packed);
const drawn = (placed: PlacedTestOrder, packed: number): Promise<Drawn> =>
  sceneDrawn(ctx, placed, packed);
const report = (orderId: string): Promise<number> => sceneReport(ctx, orderId);
const decide = (orderId: string): Promise<{ status: number; code: unknown }> =>
  sceneDecide(ctx, orderId);

async function notesOf(orderId: string): Promise<readonly StaffNote[]> {
  return jsonBody<readonly StaffNote[]>(
    await ctx.asSub(STAFF).get(`/admin/orders/${orderId}/delivery-notes`).expect(200),
  );
}

async function printCarrier(orderId: string, number: string): Promise<void> {
  await ctx
    .asSub(STAFF)
    .post(`/admin/orders/${orderId}/delivery-notes/${number}/carrier.pdf`)
    .expect(200);
}

describe("« Décider du départ » — reste abandonné (E6b + E6c1)", () => {
  it("réduit la fiche, réécrit le BL, ferme le bac, remet un BL partiel et solde la commande", async () => {
    const order = await accountOrder(1);
    expect(await report(order.id)).toBe(204);

    expect((await decide(order.id)).status).toBe(204);

    const sheet = await sheetOf(ctx, order.orderNumber);
    expect(sheet.lines.map((line) => line.quantity)).toEqual([1]);
    expect(sheet.canReportShortfall).toBe(false);
    expect(sheet.shortfallReportedAt).toBeNull();
    const fiche = jsonBody<AdminOrderView>(
      await ctx.asSub(STAFF).get(`/admin/orders/${order.id}`).expect(200),
    );
    expect(fiche.shortfall?.decision).toMatchObject({ remainder: "abandoned" });
    const [planned] = await notesOf(order.id);
    expect(planned?.lines.map((line) => line.quantity)).toEqual([1]);

    expect(await closeOrder(ctx, order.id)).toBe(204);
    await ctx.drain();
    expect(
      await ctx.prisma.outboxMessage.count({ where: { type: "packing.shortfall_cleared" } }),
    ).toBe(0);
    await handOver(ctx, order);

    const [note] = await ctx.prisma.deliveryNote.findMany({ where: { orderId: order.id } });
    const row = await ctx.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(note?.status).toBe("handed_over");
    expect(row.billableSubtotalCents).toBe(note?.subtotalCents);
    expect(row.billableTotalCents).toBe(note?.totalCents);
    expect(row.billableTotalCents).toBeLessThan(row.totalCents);
    expect(row.settledOn).toEqual(row.receivedOn);
  });

  it("une commande sans décision est soldée à la remise par la recopie de ses totaux", async () => {
    const order = await accountOrder(3);
    expect(await closeOrder(ctx, order.id)).toBe(204);
    await ctx.drain();
    await handOver(ctx, order);

    const row = await ctx.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(row.billableTotalCents).toBe(row.totalCents);
    expect(row.billableVatCents).toBe(row.vatCents);
  });

  it("refuse une seconde décision, une commande sans manque, et rien au bac — en 409 nommés", async () => {
    const order = await accountOrder(1);
    expect(await decide(order.id)).toMatchObject({
      status: 409,
      code: "orders.shortfall.nothing_to_decide",
    });
    await report(order.id);
    await decide(order.id);
    expect(await decide(order.id)).toMatchObject({
      status: 409,
      code: "orders.shortfall_decision.already_decided",
    });
    expect(await ctx.prisma.orderShortfallDecision.count()).toBe(1);
  });

  /**
   * Deux postes qui décident ENSEMBLE le même départ : le verrou du comptoir
   * (`ShortfallDesk.authorize`) en laisse passer un, l'autre relit « déjà
   * décidée » — jamais deux décisions, jamais un 500, et un seul BL réécrit.
   */
  it("deux décisions simultanées : une seule passe, l'autre est un 409 nommé", async () => {
    const order = await accountOrder(1);
    expect(await report(order.id)).toBe(204);

    const results = await Promise.all([decide(order.id), decide(order.id)]);

    expect(results.map((one) => one.status).sort()).toEqual([204, 409]);
    expect(results.find((one) => one.status === 409)?.code).toBe(
      "orders.shortfall_decision.already_decided",
    );
    expect(await ctx.prisma.orderShortfallDecision.count()).toBe(1);
    const notes = await notesOf(order.id);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.lines.map((line) => line.quantity)).toEqual([1]);
  });

  /**
   * Régression (2026-10-25) : une ligne à 0 au bac restait due à 0 sur la
   * fiche, `packing_line_quantity_check` refusait, et la décision tombait en
   * « erreur technique ».
   */
  it("une ligne à 0 au bac ne casse plus la décision, elle sort de la feuille", async () => {
    const order = await sceneAccountOrder(ctx, 3, [{ sku: BAGUETTE, quantity: 2 }]);
    expect(await report(order.id)).toBe(204);

    expect((await decide(order.id)).status).toBe(204);

    const sheet = await sheetOf(ctx, order.orderNumber);
    expect(sheet.lines.map((line) => [line.sku, line.quantity])).toEqual([[CROISSANT, 3]]);
    expect(await ctx.prisma.packingLine.count({ where: { orderId: order.id } })).toBe(1);
    const [planned] = await notesOf(order.id);
    const departing = planned?.lines.filter((line) => line.quantity > 0).map((line) => line.sku);
    expect(departing).toEqual([CROISSANT]);
    expect(await closeOrder(ctx, order.id)).toBe(204);
  });

  it("refuse « rien ne part »", async () => {
    const order = await accountOrder(0);
    await report(order.id);
    expect(await decide(order.id)).toMatchObject({
      status: 409,
      code: "orders.shortfall_decision.nothing_departs",
    });
  });

  it("décide une commande réglée par carte : le reste se rembourse au solde (plan E9)", async () => {
    const buyer = await createUser(ctx.prisma, { auth0Sub: MEMBER });
    const placed = await placeOrder(ctx, {
      buyerUserId: buyer.id,
      forDay: SERVICE_DAY,
      fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
      lines: [{ sku: CROISSANT, quantity: 3 }],
    });
    await settleCardPayments(ctx, issued);
    const order = await drawn(placed, 1);
    await report(order.id);

    expect((await decide(order.id)).status).toBe(204);
    expect((await sheetOf(ctx, order.orderNumber)).lines.map((line) => line.quantity)).toEqual([1]);
  });

  it("refuse quand le bac a changé depuis le signal, sans rien écrire", async () => {
    const order = await accountOrder(1);
    await report(order.id);
    const bag = (await sheetOf(ctx, order.orderNumber)).containerList?.[0];
    await ctx
      .asSub(STAFF)
      .post(`${packingOrderPath(order.id)}/containers/${bag?.id ?? ""}/lines/${CROISSANT}`)
      .set(INTENT_KEY, freshIntent())
      .send({ quantity: 1 })
      .expect(204);

    expect(await decide(order.id)).toMatchObject({
      status: 409,
      code: "packing.shortfall.contents_changed",
    });
    expect(await ctx.prisma.orderShortfallDecision.count()).toBe(0);
  });

  it("une décision dont le BL ne se recompose pas n'écrit rien — ni décision, ni fiche, ni signal", async () => {
    const order = await accountOrder(1);
    await report(order.id);
    // Une règle figée illisible, écrite hors de l'application : la composition du BL partiel échoue.
    await ctx.prisma.order.update({
      where: { id: order.id },
      data: { discountAdjustment: { mode: "illisible" } },
    });

    expect((await decide(order.id)).status).toBe(500);

    expect(await ctx.prisma.orderShortfallDecision.count()).toBe(0);
    const row = await ctx.prisma.orderShortfall.findUniqueOrThrow({
      where: { orderId_rank: { orderId: order.id, rank: 1 } },
    });
    expect(row.decidedAt).toBeNull();
    expect(row.reportedAt).not.toBeNull();
    const sheet = await sheetOf(ctx, order.orderNumber);
    expect(sheet.lines.map((line) => line.quantity)).toEqual([3]);
    expect(sheet.shortfallReportedAt).not.toBeNull();
  });

  it("la réouverture épargne la commande décidée et sa fiche, même si le fournil la laissait passer", async () => {
    const order = await accountOrder(1);
    await report(order.id);
    await decide(order.id);
    // Le fournil refuse déjà de rouvrir une journée entamée ; les deux gardes
    // du commerce et du colisage tiennent la course qu'il ne voit pas (plan § 13).
    await ctx.asSub(STAFF).post(`/admin/production/batch/${SERVICE_DAY}/reopen`).expect(409);
    const { confirmedAt } = await ctx.prisma.order.findUniqueOrThrow({ where: { id: order.id } });

    const released = await ctx.app
      .get(OrderPlanRelease, { strict: false })
      .releaseFromPlan(SERVICE_DAY, [order.id], confirmedAt ?? new Date(0));
    // Dans une unité de travail, comme l'abonné à la réouverture : le retrait
    // verrouille les feuilles (audit du réassort, 2026-11-02).
    const withdrawn = await ctx.app
      .get(UnitOfWork)
      .run(() =>
        ctx.app
          .get(PackingListWithdrawal, { strict: false })
          .withdrawUntouched(SERVICE_DAY, [order.id]),
      );

    expect([released, withdrawn]).toEqual([0, 0]);
    expect((await ctx.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "confirmed",
    );
  });

  it("le BL imprimé avant la décision est à réimprimer ; réimprimé, l'avertissement disparaît", async () => {
    const order = await accountOrder(1);
    const [before] = await notesOf(order.id);
    await printCarrier(order.id, before?.number ?? "");
    expect((await notesOf(order.id))[0]?.reprintNeeded).toBe(false);

    await report(order.id);
    await decide(order.id);

    expect((await notesOf(order.id))[0]?.reprintNeeded).toBe(true);
    expect((await sheetOf(ctx, order.orderNumber)).deliveryNoteReprintNeeded).toBe(true);
    await printCarrier(order.id, before?.number ?? "");
    expect((await notesOf(order.id))[0]?.reprintNeeded).toBe(false);
    expect((await sheetOf(ctx, order.orderNumber)).deliveryNoteReprintNeeded).toBe(false);
    expect((await sheetOf(ctx, order.orderNumber)).deliveryNotePrint).toBe("reprinted");
  });

  it("au poste, la commande décidée garde son reste abandonné et demande un BL jamais imprimé", async () => {
    const order = await accountOrder(1);
    expect((await sheetOf(ctx, order.orderNumber)).deliveryNotePrint).toBeNull();
    expect((await sheetOf(ctx, order.orderNumber)).shortfallDecision).toBeNull();

    await report(order.id);
    await decide(order.id);

    const sheet = await sheetOf(ctx, order.orderNumber);
    expect(sheet.abandonedRemainder?.map(({ sku, quantity }) => ({ sku, quantity }))).toEqual([
      { sku: CROISSANT, quantity: 2 },
    ]);
    // La décision elle-même, son auteur nommé par l'annuaire (Hugo, 2026-10-25).
    expect(sheet.shortfallDecision).toMatchObject({
      remainder: "abandoned",
      decidedByName: "Opérateur E2E",
    });
    expect(sheet.canDeclareReady).toBe(true);
    // Jamais imprimé : `reprintNeeded` se tait, le départ décidé non.
    expect(sheet.deliveryNoteReprintNeeded).toBe(false);
    expect(sheet.deliveryNotePrint).toBe("to_reprint");

    const [note] = await notesOf(order.id);
    await printCarrier(order.id, note?.number ?? "");
    expect((await sheetOf(ctx, order.orderNumber)).deliveryNotePrint).toBe("reprinted");
  });

  /** Régression : le comptoir tendait les quantités commandées d'un départ incomplet décidé, sans en rien dire (2026-10-25). */
  it("au comptoir, la file et la fiche disent ce qui part et le reste abandonné", async () => {
    const order = await accountOrder(1);
    await report(order.id);
    await decide(order.id);

    const file = jsonBody<HandoverQueueView>(
      await ctx.asSub(STAFF).get(`/admin/handover/file?jour=${SERVICE_DAY}`).expect(200),
    );
    const entry = file.entries.find((line) => line.orderId === order.id);
    expect(entry?.totalUnits).toBe(1);
    expect(entry?.abandonedRemainder?.map(({ sku, quantity }) => ({ sku, quantity }))).toEqual([
      { sku: CROISSANT, quantity: 2 },
    ]);
    const fiche = jsonBody<OrderHandoverView>(
      await ctx.asSub(STAFF).get(`/admin/handover/order/${order.id}`).expect(200),
    );
    expect(fiche.lines.map((line) => line.quantity)).toEqual([1]);
    expect(fiche.totalUnits).toBe(1);
  });

  /** Régression : la feuille de route comptait les pièces commandées d'un départ incomplet décidé, sans en rien dire (2026-10-25). */
  it("sur la feuille de route, l'arrêt dit ce qui part, le reste abandonné et le sort décidé", async () => {
    await ctx.prisma.deliveryZone.create({
      data: { postalPrefixes: ["73150"], label: "Val d'Isère", feeMode: "amount", feeValue: 2000 },
    });
    const placed = await sceneAccountOrder(ctx, 1, [], SCENE_DELIVERY);
    await report(placed.id);

    const before = jsonBody<DeliveryRunSheetView>(
      await ctx.asSub(STAFF).get(`/admin/delivery/run-sheet?day=${SERVICE_DAY}`).expect(200),
    ).stops.find((stop) => stop.orderId === placed.id);
    expect(before?.totalUnits).toBe(3);
    expect(before?.shortfall ?? null).toBeNull();

    await decide(placed.id);
    const stop = jsonBody<DeliveryRunSheetView>(
      await ctx.asSub(STAFF).get(`/admin/delivery/run-sheet?day=${SERVICE_DAY}`).expect(200),
    ).stops.find((line) => line.orderId === placed.id);
    expect(stop?.totalUnits).toBe(1);
    expect(stop?.shortfall?.remainder).toBe("abandoned");
    expect(stop?.shortfall?.lines.map(({ sku, quantity }) => ({ sku, quantity }))).toEqual([
      { sku: CROISSANT, quantity: 2 },
    ]);
  });
});
