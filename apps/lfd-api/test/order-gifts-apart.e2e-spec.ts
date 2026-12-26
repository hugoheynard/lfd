/**
 * E2E d'une commande qui porte le même article **payé et offert** : 2 cidres payés, 3
 * offerts, rangés à part (`documentation/promotions/plan-une-seule-bouteille.md`).
 *
 * Le client paie 2 cidres et rien d'autre ; tout ce qui prépare la commande en compte 5.
 * L'offre est créée par sa route, et la passation écrit le cadeau.
 */
import { Buffer } from "node:buffer";

import type { AdminOrderEstimateView } from "@lfd/backoffice-contracts";
import type { OrderRevisionQuoteView } from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";

import { invoiceDocumentLinesSchema } from "../src/invoicing/documents/infrastructure/invoice-document-json.js";
import {
  type DeliveryNoteReconciliationReport,
  ReconcileDeliveryNotesCommand,
} from "../src/lafoliecoffee/delivery-notes/application/commands/reconcile-delivery-notes.command.js";
import { SaleReferenceUsage } from "../src/pim/catalogue/product/domain/ports/sale-reference-usage.js";
import { pdfText } from "../src/lafoliecoffee/orders/domain/services/__tests__/pdf-text.js";
import { jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { handOver, pickupSite, type PlacedTestOrder } from "./order-factory.js";
import {
  accountCustomer,
  amongLines,
  apartGiftOf,
  createOffer,
  customer,
  detailOf,
  GALETTE,
  giftDecor,
  linesOf,
  moneyOf,
  offerView,
  order,
  repriced,
  OTHER as COLA,
  staffOnly,
  type TestCustomer,
} from "./order-gifts-scene.js";
import {
  bagLines,
  closeOrder,
  closePlan,
  completeLine,
  packingOrderPath,
  SERVICE_DAY,
  sheetOf,
  STAFF,
  worksheetLine,
} from "./production-day-fixture.js";
import { onlyVariant, posePromotion, promotionTerms } from "./promotion-fixtures.js";
import { deliver, pay, sellingEntity, setStart, today } from "./retail-sales-scene.js";
import {
  billableOf,
  bootShortfallCardScene,
  relayAll,
  resetScene,
  shortfallRequests,
  type CapturingMailer,
  type ScriptedRefunds,
} from "./shortfall-card-refund-scene.js";

/** L'article vendu ET offert. */
const SHARED = COLA;
const BASKET = [
  { sku: GALETTE, quantity: 3 },
  { sku: SHARED, quantity: 2 },
];

let ctx: E2eContext;
let mailer: CapturingMailer;
let refunds: ScriptedRefunds;

beforeAll(async () => {
  ({ ctx, mailer, refunds } = await bootShortfallCardScene());
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await resetScene(ctx, mailer, refunds);
  await giftDecor(ctx);
});

const staff = () => ctx.asSub(STAFF);

interface Gifted {
  readonly placed: PlacedTestOrder;
  readonly offerId: string;
  readonly buyer: TestCustomer;
}

/** Une commande de particulier payée : 3 galettes, 2 cidres payés, 3 offerts à part. */
async function gifted(): Promise<Gifted> {
  const buyer = await customer(ctx);
  const offerId = await createOffer(ctx, { itemSku: SHARED });
  const placed = await order(ctx, buyer.id, { lines: BASKET });
  await pay(ctx, placed);
  return { placed, offerId, buyer };
}

/** Tout sorti du four, tout au sac sauf ce qu'on dit manquer. */
async function packedShort(placed: PlacedTestOrder, missing: Readonly<Record<string, number>>) {
  await closePlan(ctx);
  await ctx.drain();
  for (const sku of [GALETTE, SHARED]) {
    expect(await completeLine(ctx, sku)).toBe(204);
  }
  await ctx.drain();
  const sheet = await sheetOf(ctx, placed.orderNumber);
  const bagged = sheet.lines
    .map((line) => ({ sku: line.sku, quantity: line.quantity - (missing[line.sku] ?? 0) }))
    .filter((line) => line.quantity > 0);
  expect(await bagLines(ctx, sheet, bagged)).toBe(204);
}

async function decided(placed: PlacedTestOrder): Promise<void> {
  await staff()
    .post(`${packingOrderPath(placed.id)}/shortfall`)
    .expect(204);
  await ctx.drain();
  await staff()
    .post(`/admin/orders/${placed.id}/shortfall-decision`)
    .send({ remainder: "abandoned" })
    .expect(204);
  await ctx.drain();
}

async function closedAndHandedOver(placed: PlacedTestOrder): Promise<void> {
  expect(await closeOrder(ctx, placed.id)).toBe(204);
  await ctx.drain();
  await handOver(ctx, placed);
  await relayAll(ctx);
}

/** Les cidres du bon : quantité, total HT, et leur marque. */
async function ciderNoteLines(orderId: string) {
  const note = await ctx.prisma.deliveryNote.findFirstOrThrow({
    where: { orderId },
    include: { lines: { orderBy: { id: "asc" } } },
  });
  return note.lines
    .filter((line) => line.sku === SHARED)
    .map((line) => [line.quantity, line.lineTotalCents > 0, line.gift]);
}

/** Le contrôle des bons : il ne réécrit rien, et ne trouve aucun écart. */
async function reconciled(): Promise<void> {
  const report = await ctx.app
    .get(CommandBus)
    .execute<ReconcileDeliveryNotesCommand, DeliveryNoteReconciliationReport>(
      new ReconcileDeliveryNotesCommand(),
    );
  expect(report).toMatchObject({
    created: 0,
    advanced: 0,
    voided: 0,
    completed: 0,
    failed: 0,
    unrepaired: [],
    terms: { gaps: [] },
    billing: { closed: 0, corrected: 0, gaps: [] },
  });
}

async function receiptOf(placed: PlacedTestOrder): Promise<string> {
  const response = await staff()
    .get(`/admin/orders/${placed.id}/recu.pdf`)
    .buffer(true)
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        callback(null, Buffer.concat(chunks));
      });
    })
    .expect(200);
  const body: unknown = response.body;
  return pdfText(Buffer.isBuffer(body) ? body : Buffer.alloc(0));
}

/** L'étiquette TTC du cidre, telle que la commande l'a figée : « 8,00 ». */
async function ciderLabel(placed: PlacedTestOrder): Promise<string> {
  const { valueTtcCents } = await ctx.prisma.orderGift.findUniqueOrThrow({
    where: { orderId: placed.id },
  });
  return ((valueTtcCents ?? 0) / 100).toFixed(2).replace(".", ",");
}

/** La ligne offerte du reçu : « 3valeur 8,00 € 0,00 € … offert ». */
function offeredOn(text: string) {
  const [, quantity, value] = /(\d)valeur (\d+,\d\d).*?offert/u.exec(text) ?? [];
  return { quantity, value };
}

/** La facture que le particulier demande après coup. */
async function retailInvoiceOf(placed: PlacedTestOrder) {
  await staff()
    .post(`/admin/accounting/orders/${placed.id}/retail-invoice`)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: "Camille Martin",
      addressLines: ["3 rue de Boigne", "73000 Chambéry"],
      countryCode: "FR",
    })
    .expect(201);
  return ctx.prisma.invoice.findFirstOrThrow({
    where: { orders: { some: { orderId: placed.id } } },
  });
}

describe("tout ce qui prépare en compte 5, le client en paie 2", () => {
  it("🔴 atelier, colisage, retrait et bon remis", async () => {
    const { placed } = await gifted();
    const { totalCents } = await moneyOf(ctx, placed.id);

    await packedShort(placed, {});

    expect((await worksheetLine(ctx, SHARED)).quantity).toBe(5);
    const sheet = await sheetOf(ctx, placed.orderNumber);
    expect(sheet.lines.filter((line) => line.sku === SHARED).map((line) => line.quantity)).toEqual([
      5,
    ]);
    const { handoverToken } = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: placed.id },
      select: { handoverToken: true },
    });
    expect(await closeOrder(ctx, placed.id)).toBe(204);
    await ctx.drain();
    const counter = await staff()
      .get(`/admin/handover/${handoverToken ?? ""}`)
      .expect(200);
    const { lines } = counter.body as { lines: { sku: string; quantity: number }[] };
    expect(lines.filter((line) => line.sku === SHARED).map((line) => line.quantity)).toEqual([5]);

    await handOver(ctx, placed);
    await relayAll(ctx);
    expect(await ciderNoteLines(placed.id)).toEqual([
      [2, true, false],
      [3, false, true],
    ]);
    expect(await billableOf(ctx, placed.id)).toBe(totalCents);
    await reconciled();
  });

  it("🔴 le reçu dit 2 payés et 3 offerts à leur valeur, pour le total et la TVA de 2 payés", async () => {
    await setStart(ctx, await sellingEntity(ctx), today()).expect(204);
    const plain = await order(ctx, (await customer(ctx)).id, { lines: BASKET });
    await pay(ctx, plain);
    const { placed } = await gifted();
    expect(await moneyOf(ctx, placed.id)).toEqual(await moneyOf(ctx, plain.id));
    await deliver(ctx, plain);
    await deliver(ctx, placed);
    // Le prix du jour ne compte plus : la valeur est celle de la passation.
    const label = await ciderLabel(placed);
    await repriced(ctx, SHARED, 999_000);

    const text = await receiptOf(placed);
    expect(offeredOn(text)).toEqual({ quantity: "3", value: label });
    // Tout ce qui suit les articles est celui de la commande sans cadeau.
    const foot = (said: string) => said.slice(said.lastIndexOf("Articles")).replace(/ORD\S*/u, "");
    expect(foot(text)).toContain("Total TTC");
    expect(foot(text)).toBe(foot(await receiptOf(plain)));
  });

  it("🔴 4 cidres partent : rien n'est remboursé, 2 payés et 2 offerts sont remis, et les papiers le disent", async () => {
    await setStart(ctx, await sellingEntity(ctx), today()).expect(204);
    const { placed } = await gifted();
    const { totalCents } = await moneyOf(ctx, placed.id);
    await packedShort(placed, { [SHARED]: 1 });
    await decided(placed);
    await closedAndHandedOver(placed);

    expect(await billableOf(ctx, placed.id)).toBe(totalCents);
    expect((await shortfallRequests(ctx, placed.id)).requests).toEqual([]);
    expect(refunds.issued).toEqual([]);
    expect(await ciderNoteLines(placed.id)).toEqual([
      [2, true, false],
      [2, false, true],
    ]);
    await reconciled();
    expect(await billableOf(ctx, placed.id)).toBe(totalCents);

    const value = await ciderLabel(placed);
    expect(offeredOn(await receiptOf(placed))).toEqual({ quantity: "2", value });
    const invoice = await retailInvoiceOf(placed);
    const { valueMillicents } = await ctx.prisma.orderGift.findUniqueOrThrow({
      where: { orderId: placed.id },
    });
    expect(invoice.totalTtcCents).toBe(totalCents);
    expect(
      invoiceDocumentLinesSchema
        .parse(invoice.lines)
        .filter((line) => line.itemReference === SHARED),
    ).toMatchObject([
      { quantityThousandths: 2_000, unitPriceMillicents: valueMillicents },
      {
        quantityThousandths: 2_000,
        unitPriceMillicents: 0,
        amountCents: 0,
        grossUnitPriceMillicents: valueMillicents,
        allowanceReasons: ["Offert"],
      },
    ]);
  });

  it("🔴 1 cidre part : un payé manque, et le reliquat porte 1 payé et 3 offerts", async () => {
    const { placed, offerId } = await gifted();
    await packedShort(placed, { [SHARED]: 4 });
    await decided(placed);
    const before = await moneyOf(ctx, placed.id);
    const backorder = await ctx.prisma.backorder.findUniqueOrThrow({
      where: { originOrderId: placed.id },
    });
    expect(backorder.lines).toMatchObject([{ sku: SHARED, quantity: 4 }]);

    const id = await converted(backorder.id);

    expect(await linesOf(ctx, id)).toEqual([`${SHARED}×1`, `${SHARED}×3*`]);
    const origin = await apartGiftOf(ctx, placed.id);
    expect(await apartGiftOf(ctx, id)).toEqual(origin);
    const [cider] = before.lines.filter((line) => line.sku === SHARED);
    expect((await moneyOf(ctx, id)).lines[0]?.unitPriceMillicents).toBe(cider?.unitPriceMillicents);
    // Le cadeau de l'origine est déjà compté sur elle (C9).
    expect((await offerView(ctx, offerId)).tally).toMatchObject({
      engagedOrders: 1,
      engagedGifts: 3,
    });

    await closedAndHandedOver(placed);
    expect(await ciderNoteLines(placed.id)).toEqual([
      [1, true, false],
      [0, false, true],
    ]);
    expect(await billableOf(ctx, placed.id)).toBeLessThan(before.totalCents);
  });

  it("🔴 un reliquat tout offert : aucune ligne payée, un bon qui porte le cadeau", async () => {
    const { placed } = await gifted();
    await packedShort(placed, { [SHARED]: 2 });
    await decided(placed);
    const { id: backorderId } = await ctx.prisma.backorder.findUniqueOrThrow({
      where: { originOrderId: placed.id },
    });

    const id = await converted(backorderId);

    expect(await linesOf(ctx, id)).toEqual([`${SHARED}×2*`]);
    expect(await apartGiftOf(ctx, id)).toMatchObject({ sku: SHARED, quantity: 2 });
    expect((await moneyOf(ctx, id)).totalCents).toBe(0);
    const { orderNumber } = await ctx.prisma.order.findUniqueOrThrow({ where: { id } });
    await deliver(ctx, { orderNumber });
    expect(await ciderNoteLines(id)).toEqual([[2, false, true]]);
    await reconciled();
  });

  /** La transformation du reliquat d'un particulier, réglée à la boutique. */
  async function converted(backorderId: string): Promise<string> {
    const sent = {
      venue: "shop_till",
      fulfillmentMethod: "pickup",
      pickupAddressId: await pickupSite(ctx.prisma),
      deliveryAddress: null,
      deliveryAddressId: null,
      requestedDeliveryDate: serviceDay(9),
      requestedWindow: { start: "07:00", end: "08:00" },
      note: "",
    };
    const quoted = jsonBody<AdminOrderEstimateView>(
      await staff().post(`/admin/backorders/${backorderId}/quote`).send(sent).expect(200),
    );
    const response = await staff()
      .post(`/admin/backorders/${backorderId}/convert`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...sent, expectedTotalCents: quoted.amounts?.totalCents ?? -1 })
      .expect(201);
    return jsonBody<{ id: string }>(response).id;
  }
});

describe("une modification", () => {
  async function proGifted() {
    await staffOnly(ctx);
    const buyer = await accountCustomer(ctx);
    const offerId = await createOffer(ctx, { audience: "pro", itemSku: SHARED });
    const placed = await order(ctx, buyer.id, {
      companyId: buyer.companyId,
      settlement: "account",
      forDay: SERVICE_DAY,
      lines: BASKET,
    });
    return { placed, offerId };
  }

  const body = async (revision: number, lines: typeof BASKET) => ({
    expectedRevision: revision,
    fulfillmentMethod: "pickup",
    pickupAddressId: await pickupSite(ctx.prisma),
    requestedWindow: { start: "07:00", end: "08:00" },
    requestedDeliveryDate: SERVICE_DAY,
    note: "",
    lines,
  });

  it("🔴 le cadeau suit les galettes et reste à part, les cidres payés sont ceux demandés", async () => {
    // Une remise de panier sur le cidre payé : elle se rejoue sans voir l'offert.
    await posePromotion(
      staff(),
      promotionTerms({
        scope: onlyVariant(SHARED),
        effect: { kind: "percent_off", value: 1_000 },
        fulfillment: { kind: "basket", pickup: "all", delivery: "all" },
      }),
    );
    const { placed, offerId } = await proGifted();
    const { discountCents } = await moneyOf(ctx, placed.id);
    expect(discountCents).toBeGreaterThan(0);
    const wanted = [
      { sku: GALETTE, quantity: 2 },
      { sku: SHARED, quantity: 4 },
    ];

    const quote = jsonBody<OrderRevisionQuoteView>(
      await staff()
        .post(`/admin/orders/${placed.id}/revisions/quote`)
        .send(await body(0, wanted))
        .expect(200),
    );
    expect(quote.gifts).toMatchObject([{ sku: SHARED, quantity: 2 }]);
    expect(
      quote.lines
        .filter((line) => line.sku === SHARED)
        .map((line) => [line.quantity, line.gift ?? false, line.lineTotalCents > 0]),
    ).toEqual([
      [4, false, true],
      [2, true, false],
    ]);
    await staff()
      .post(`/admin/orders/${placed.id}/revisions`)
      .send(await body(0, wanted))
      .expect(200);

    expect(await linesOf(ctx, placed.id)).toEqual([`${GALETTE}×2`, `${SHARED}×4`, `${SHARED}×2*`]);
    expect(await apartGiftOf(ctx, placed.id)).toMatchObject({ sku: SHARED, quantity: 2 });
    expect((await moneyOf(ctx, placed.id)).discountCents).toBe(discountCents * 2);
    expect((await offerView(ctx, offerId)).tally).toMatchObject({ engagedGifts: 2 });
    // L'archive garde le cadeau remplacé.
    const { composition } = await ctx.prisma.orderRevisionEntry.findFirstOrThrow({
      where: { orderId: placed.id },
    });
    expect(composition).toMatchObject({ gift: { sku: SHARED, quantity: 3 } });

    await closePlan(ctx);
    await ctx.drain();
    expect((await worksheetLine(ctx, SHARED)).quantity).toBe(6);
  });

  it("après l'arrêt du plan, le fournil reçoit l'article une fois, cadeau compris", async () => {
    const { placed } = await proGifted();
    await closePlan(ctx);
    await ctx.drain();

    await staff()
      .post(`/admin/orders/${placed.id}/revisions`)
      .send(
        await body(0, [
          { sku: GALETTE, quantity: 3 },
          { sku: SHARED, quantity: 3 },
        ]),
      )
      .expect(200);
    await ctx.drain();

    expect((await worksheetLine(ctx, SHARED)).quantity).toBe(6);
    const sheet = await sheetOf(ctx, placed.orderNumber);
    expect(sheet.lines.find((line) => line.sku === SHARED)?.quantity).toBe(6);
  });

  it("la dernière galette partie, le cadeau part avec elle ; les cidres payés restent", async () => {
    const { placed } = await proGifted();
    await staff()
      .post(`/admin/orders/${placed.id}/revisions`)
      .send(await body(0, [{ sku: SHARED, quantity: 2 }]))
      .expect(200);
    expect(await linesOf(ctx, placed.id)).toEqual([`${SHARED}×2`]);
    expect(await apartGiftOf(ctx, placed.id)).toBeNull();
  });
});

describe("ce que lisent les écrans et les autres métiers", () => {
  it("la commande sert `gifts` et garde la ligne marquée, sous les deux formes", async () => {
    const { placed, buyer } = await gifted();
    const view = await detailOf(ctx, buyer.sub, placed.id);
    const paid = view.lines.find((line) => line.sku === SHARED && line.gift !== true);
    expect(view.gifts).toMatchObject([
      { sku: SHARED, quantity: 3, unitValueMillicents: paid?.unitPriceMillicents },
    ]);
    expect(view.gifts?.[0]?.unitValueTtcCents).toBeGreaterThan(0);
    expect(
      view.lines
        .filter((line) => line.sku === SHARED)
        .map((line) => [line.quantity, line.gift ?? false]),
    ).toEqual([
      [2, false],
      [3, true],
    ]);

    // Une commande d'avant : même vue, sans valeur inventée.
    const other = await customer(ctx);
    const before = await order(ctx, other.id);
    await amongLines(ctx, before.id);
    expect(await linesOf(ctx, before.id)).toEqual([`${GALETTE}×3`, `${SHARED}×3*`]);
    expect(await apartGiftOf(ctx, before.id)).toBeNull();
    const legacy = await detailOf(ctx, other.sub, before.id);
    expect(legacy.gifts).toMatchObject([
      { sku: SHARED, quantity: 3, unitValueMillicents: null, unitValueTtcCents: null },
    ]);
    expect(legacy.lines.filter((line) => line.gift === true)).toHaveLength(1);
  });

  it("un article seulement offert est un article déjà commandé", async () => {
    const { placed } = await gifted();
    await ctx.prisma.orderLine.delete({
      where: { orderId_sku: { orderId: placed.id, sku: SHARED } },
    });
    const { sku } = await ctx.prisma.orderGift.findUniqueOrThrow({
      where: { orderId: placed.id },
    });
    const uses = await ctx.app
      .get(SaleReferenceUsage, { strict: false })
      .usesOf([{ sku, productSku: sku, isDefault: false }]);
    expect(uses.get(sku)).toContain("order");
  });

  it("un cadeau écrit, changé ou retiré fait avancer le journal des commandes", async () => {
    const { placed } = await gifted();
    const version = async () =>
      (
        await ctx.prisma.$queryRaw<{ id: number }[]>`
        SELECT COALESCE(MAX("id"), 0)::int AS "id" FROM "public"."order_change"`
      )[0]?.id ?? 0;
    const where = { orderId: placed.id };
    const born = await version();
    await ctx.prisma.orderGift.update({ where, data: { quantity: 4 } });
    const changed = await version();
    await ctx.prisma.orderGift.delete({ where });
    expect(changed).toBeGreaterThan(born);
    expect(await version()).toBeGreaterThan(changed);
  });

  it("la base refuse une valeur nulle, et une quantité nulle", async () => {
    const { placed } = await gifted();
    for (const data of [{ valueMillicents: 0 }, { valueTtcCents: 0 }, { quantity: 0 }]) {
      await expect(
        ctx.prisma.orderGift.update({ where: { orderId: placed.id }, data }),
      ).rejects.toThrow();
    }
  });
});
