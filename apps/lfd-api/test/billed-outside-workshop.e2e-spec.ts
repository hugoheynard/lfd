/**
 * E2E d'une **commande facturée hors de l'application, du fournil à la porte**
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 9).
 *
 * Ce qui ne se prouve qu'ici : le plan arrêté et le colisage la prennent, la tournée
 * la charge et la remet sans e-mail « en route », le bon de livraison rendu par la
 * vraie route n'a pas de prix, et son reliquat ne passe jamais par la caisse.
 */
import type { AdminBackorderView, AdminOrderView } from "@lfd/contracts";
import type request from "supertest";

import { pdfText } from "../src/lafoliecoffee/orders/domain/services/__tests__/pdf-text.js";
import { counterReady, OUTSIDE_SKU, placeBilledOutside } from "./billed-outside-order.js";
import { binTypeId, depart, loadBin } from "./delivery-loading-scene.js";
import { addVehicle, assign, openRound } from "./delivery-rounds-scene.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import {
  bagLines,
  bootstrapProductionDay,
  closeOrder,
  closePlan,
  coliseOrder,
  markLine,
  packing,
  SERVICE_DAY,
  sheetOf,
  STAFF,
  worksheetLine,
} from "./production-day-fixture.js";
import { decide, report } from "./shortfall-decision-scene.js";

let ctx: E2eContext;
let buyerUserId: string;
let site: string;

beforeAll(async () => {
  ({ ctx } = await bootstrapProductionDay());
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  buyerUserId = (await createUser(ctx.prisma, { auth0Sub: "auth0|buffet" })).id;
  site = await counterReady(ctx, STAFF);
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(STAFF);

async function placed(method: "pickup" | "delivery", quantity = 6) {
  const id = await placeBilledOutside(ctx, {
    buyerUserId,
    site,
    day: SERVICE_DAY,
    method,
    quantity,
    sub: STAFF,
  });
  return ctx.prisma.order.findUniqueOrThrow({
    where: { id },
    select: { id: true, orderNumber: true },
  });
}

const customerMails = () =>
  ctx.prisma.mailRequest.count({ where: { template: { startsWith: "customer." } } });

/** Un PDF entier : supertest ne sait pas lire ce type sans qu'on accumule ses octets. */
function pdfOf(call: request.Test): request.Test {
  return call.buffer(true).parse((response, done) => {
    const chunks: Buffer[] = [];
    response.on("data", (chunk: Buffer) => chunks.push(chunk));
    response.on("end", () => {
      done(null, Buffer.concat(chunks));
    });
  });
}

async function textOf(call: request.Test): Promise<string> {
  const body: unknown = (await pdfOf(call).expect(200)).body;
  return pdfText(Buffer.isBuffer(body) ? body : Buffer.alloc(0));
}

describe("au fournil et à la remise", () => {
  it("entre au plan et au colisage ; la colonne Règlement dit où elle se facture", async () => {
    const order = await placed("pickup");
    await closePlan(ctx);
    await ctx.drain();

    expect((await worksheetLine(ctx, OUTSIDE_SKU)).quantity).toBe(6);
    expect((await packing(ctx)).sheets.map((sheet) => sheet.orderId)).toEqual([order.id]);
    const frozen = await ctx.prisma.productionOrder.findFirstOrThrow({
      where: { orderId: order.id },
      select: { sheetSettlement: true },
    });
    expect(frozen.sheetSettlement).toEqual({
      kind: "account",
      label: "Facturée hors de l'application",
    });
  });

  it("🔴 part en tournée et se remet : aucun e-mail, un bon de livraison sans prix", async () => {
    const order = await placed("delivery");
    await closePlan(ctx);
    await ctx.drain();
    expect(await markLine(ctx, OUTSIDE_SKU)).toBe(204);
    await ctx.drain();
    const binId = await coliseOrder(ctx, {
      staff: STAFF,
      day: SERVICE_DAY,
      orderId: order.id,
      container: { nature: "bin", binTypeId: await binTypeId(ctx), half: false, innerBags: 0 },
    });
    await ctx.drain();
    const roundId = await openRound(ctx, SERVICE_DAY, await addVehicle(ctx, "Kangoo"));
    await assign(ctx, SERVICE_DAY, roundId, order.id);
    await loadBin(ctx, roundId, { binId: binId ?? "" }).expect(204);
    expect((await depart(ctx, roundId)).status).toBe(204);
    await ctx.drain();
    await staff().post(`/admin/handover/manual/${order.orderNumber}`).expect(201);
    await ctx.drain();

    expect(await ctx.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
      status: "fulfilled",
      paymentStatus: "not_required",
      settlementVenue: "billed_outside",
    });
    expect(await customerMails()).toBe(0);
    const notes = jsonBody<readonly { readonly number: string }[]>(
      await staff().get(`/admin/orders/${order.id}/delivery-notes`).expect(200),
    );
    const note = await textOf(
      staff().post(`/admin/orders/${order.id}/delivery-notes/${notes[0]?.number ?? ""}/client.pdf`),
    );
    const purchaseOrder = await textOf(staff().get(`/admin/orders/${order.id}/bon.pdf`));
    for (const paper of [note, purchaseOrder]) {
      expect(paper).toContain("hors de l'application.");
      expect(paper).not.toContain("\u0080");
      expect(paper).not.toContain("Total");
    }
  });

  it("prête au retrait : aucun e-mail", async () => {
    const order = await placed("pickup");
    await closePlan(ctx);
    await ctx.drain();
    expect(await markLine(ctx, OUTSIDE_SKU)).toBe(204);
    await ctx.drain();
    await bagLines(ctx, await sheetOf(ctx, order.orderNumber));
    expect(await closeOrder(ctx, order.id)).toBe(204);
    await ctx.drain();

    expect(await customerMails()).toBe(0);
  });
});

describe("le départ incomplet et son reliquat", () => {
  async function backorderOf(): Promise<{ readonly orderId: string; readonly id: string }> {
    const order = await placed("pickup", 3);
    await closePlan(ctx);
    await ctx.drain();
    expect(await markLine(ctx, OUTSIDE_SKU)).toBe(204);
    await ctx.drain();
    const sheet = await sheetOf(ctx, order.orderNumber);
    expect(await bagLines(ctx, sheet, [{ sku: OUTSIDE_SKU, quantity: 1 }])).toBe(204);
    expect(await report(ctx, order.id)).toBe(204);
    expect((await decide(ctx, order.id)).status).toBe(204);
    const { id } = await ctx.prisma.backorder.findUniqueOrThrow({
      where: { originOrderId: order.id },
    });
    return { orderId: order.id, id };
  }

  const body = (venue: "shop_till" | "offered") => ({
    venue,
    ...(venue === "offered"
      ? { offer: { nature: "goodwill", note: "Le reste du buffet", notifyCustomer: false } }
      : {}),
    fulfillmentMethod: "pickup",
    pickupAddressId: site,
    deliveryAddress: null,
    deliveryAddressId: null,
    requestedDeliveryDate: SERVICE_DAY,
    requestedWindow: { start: "07:00", end: "08:00" },
    note: "",
  });

  it("🔴 jamais « à régler en boutique », au devis comme à la transformation (409)", async () => {
    const { orderId, id } = await backorderOf();

    const quoted = await staff().post(`/admin/backorders/${id}/quote`).send(body("shop_till"));
    const converted = await staff()
      .post(`/admin/backorders/${id}/convert`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...body("shop_till"), expectedTotalCents: 1 });

    for (const refused of [quoted, converted]) {
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: "orders.backorder.billed_outside" });
    }
    const [listed] = jsonBody<readonly AdminBackorderView[]>(
      await staff().get("/admin/backorders").expect(200),
    );
    expect(listed).toMatchObject({ id, state: "open", offeredOnly: true });
    const detail = jsonBody<AdminOrderView>(
      await staff().get(`/admin/orders/${orderId}`).expect(200),
    );
    expect(detail.backorder).toMatchObject({ offeredOnly: true });
    // Rien à rendre chez nous : aucune demande de remboursement.
    expect(await ctx.prisma.cardRefundRequest.count()).toBe(0);
    expect(await customerMails()).toBe(0);
  });

  it("s'offre", async () => {
    const { id } = await backorderOf();
    await staff()
      .post(`/admin/backorders/${id}/convert`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...body("offered"), expectedTotalCents: 0 })
      .expect(201);
    expect((await ctx.prisma.backorder.findUniqueOrThrow({ where: { id } })).state).toBe(
      "converted",
    );
  });

  it("s'abandonne", async () => {
    const { id } = await backorderOf();
    await staff().post(`/admin/backorders/${id}/abandon`).expect(204);
    expect((await ctx.prisma.backorder.findUniqueOrThrow({ where: { id } })).state).toBe(
      "abandoned",
    );
  });
});
