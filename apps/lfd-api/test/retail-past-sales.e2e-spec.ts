/**
 * E2E d'**« Enregistrer la vente passée »**
 * (`documentation/comptabilite/facturation/plan-factures-des-particuliers.md`,
 * § 2.6) : une commande de particulier d'avant la date de départ a sa vente, à sa
 * vraie date, par un geste.
 *
 * Ce que seul le vrai SQL prouve : l'écriture datée du jour de livraison et son
 * seul départ, les montants d'une commande sans détail par taux relus en base,
 * une seule vente sous deux gestes simultanés, et une file des ventes à reprendre
 * qu'un refus ne touche pas. Jours relatifs.
 */
import { Buffer } from "node:buffer";

import type { RetailInvoiceDeskView, UnconfirmedDeliveriesView } from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import type request from "supertest";

import { pdfText } from "../src/lafoliecoffee/orders/domain/services/__tests__/pdf-text.js";
import { daysAgo, E2E_STAFF_ID, jsonBody, type E2eContext } from "./e2e-harness.js";
import { createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { exportedCsv } from "./ledger-export-gesture.js";
import type { OrderSeed, PlacedTestOrder } from "./order-factory.js";
import { STAFF } from "./production-day-fixture.js";
import {
  BREAD,
  dashboardRefund,
  deliver,
  PASTRY,
  pay,
  recordPast,
  retailOrder,
  saleOf,
  sellingEntity,
  setStart,
  stateOf,
  threeRateLabels,
  today,
  withoutTtcDetail,
} from "./retail-sales-scene.js";
import {
  bootShortfallCardScene,
  relayAll,
  resetScene,
  type CapturingMailer,
  type ScriptedRefunds,
} from "./shortfall-card-refund-scene.js";

const PLACED = new Date(daysAgo(12));
const DELIVERED = new Date(daysAgo(10));
const DELIVERY_DAY = instantToLocal(DELIVERED).day;

let ctx: E2eContext;
let mailer: CapturingMailer;
let refunds: ScriptedRefunds;
let entityId: string;

beforeAll(async () => {
  ({ ctx, mailer, refunds } = await bootShortfallCardScene());
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await resetScene(ctx, mailer, refunds);
  await threeRateLabels(ctx);
  entityId = await sellingEntity(ctx);
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(STAFF);
const start = () => setStart(ctx, entityId, today()).expect(204);

/** Une commande passée il y a douze jours, payée, livrée il y a dix. */
async function past(
  over: Partial<OrderSeed> = {},
  before: (orderId: string) => Promise<void> = () => Promise.resolve(),
): Promise<PlacedTestOrder> {
  const order = await retailOrder(ctx, { placedAt: PLACED, ...over });
  await pay(ctx, order);
  await before(order.id);
  await deliver(ctx, order, DELIVERED);
  return order;
}

const deskPath = (orderId: string) => `/admin/accounting/orders/${orderId}/retail-invoice`;

async function deskOf(orderId: string): Promise<RetailInvoiceDeskView> {
  return jsonBody<RetailInvoiceDeskView>(await staff().get(deskPath(orderId)).expect(200));
}

async function refusalOf(orderId: string): Promise<{ code: string; message: string }> {
  return jsonBody<{ code: string; message: string }>(await recordPast(ctx, orderId).expect(409));
}

/** Le corps brut : supertest ne lit pas un PDF tout seul. */
async function receiptOf(orderId: string): Promise<string> {
  const test: request.Test = staff().get(`/admin/orders/${orderId}/recu.pdf`);
  const response = await test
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

async function establishInvoice(orderId: string) {
  await staff()
    .post(deskPath(orderId))
    .set(INTENT_KEY, freshIntent())
    .send({
      name: "Camille Martin",
      addressLines: ["3 rue de Boigne", "73000 Chambéry"],
      countryCode: "FR",
    })
    .expect(201);
  await relayAll(ctx);
  return ctx.prisma.invoice.findFirstOrThrow({
    where: { orders: { some: { orderId } }, type: "380" },
  });
}

/** `[date, compte, débit, crédit]` de chaque écriture d'une commande. */
function entriesOf(csv: string, orderNumber: string): readonly (readonly string[])[] {
  return csv
    .split("\r\n")
    .slice(1, -1)
    .map((row) => row.split(";").map((cell) => cell.replaceAll('"', "")))
    .filter((cells) => cells[2] === orderNumber)
    .map((cells) => [cells[1] ?? "", cells[3] ?? "", cells[5] ?? "", cells[6] ?? ""]);
}

describe("une commande d'avant la date de départ", () => {
  it("a sa vente, à sa vraie date : l'écran l'offre, l'export la date de la livraison, une fois", async () => {
    await start();
    const order = await past();
    expect(await saleOf(ctx, order.id)).toBeNull();
    const before = await deskOf(order.id);
    expect(before.refusal).toContain("n'est pas enregistrée");
    expect(before.pastSale).toEqual({ refusal: null, entryDay: DELIVERY_DAY });

    const key = freshIntent();
    await recordPast(ctx, order.id, key).expect(204);
    await recordPast(ctx, order.id, key).expect(204);

    const sale = await saleOf(ctx, order.id);
    expect(sale).toMatchObject({
      ttcCents: 2_100,
      htCents: 1_990,
      recordedByStaffId: E2E_STAFF_ID,
      movements: [],
    });
    expect(sale?.settledOn.toISOString().slice(0, 10)).toBe(DELIVERY_DAY);
    const after = await deskOf(order.id);
    expect(after).toMatchObject({ refusal: null, invoice: null });
    expect(after).not.toHaveProperty("pastSale");
    expect(await receiptOf(order.id)).toContain("19,90");

    const [year, month, day] = DELIVERY_DAY.split("-");
    const rows = entriesOf(await exportedCsv(staff(), entityId), order.orderNumber);
    expect(rows).toHaveLength(3);
    for (const [date] of rows) {
      expect(date).toBe(`${day ?? ""}/${month ?? ""}/${year ?? ""}`);
    }
    await staff()
      .post("/admin/accounting/ledger-exports")
      .set(INTENT_KEY, freshIntent())
      .send({ legalEntityId: entityId })
      .expect(409);
    expect(await ctx.prisma.ledgerExportRetailEntry.count()).toBe(1);
  });

  it("suit ses remboursements, d'avant et d'après le geste", async () => {
    await start();
    const order = await past();
    await dashboardRefund(ctx, order, "re_before", 500);
    await recordPast(ctx, order.id).expect(204);
    await dashboardRefund(ctx, order, "re_after", 300);
    expect((await saleOf(ctx, order.id))?.movements.map((one) => one.ttcCents)).toEqual([500, 300]);
  });

  it("deux gestes simultanés : une seule vente", async () => {
    await start();
    const order = await past();
    const answers = await Promise.all([recordPast(ctx, order.id), recordPast(ctx, order.id)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 409]);
    expect(await ctx.prisma.retailSale.count()).toBe(1);
  });

  it("soldée avant la date, elle attendait dans la file : le geste l'en sort", async () => {
    const order = await past();
    expect(await ctx.prisma.unrecordedRetailSale.count({ where: { closedAt: null } })).toBe(1);
    expect((await refusalOf(order.id)).code).toBe("accounting.past_retail_sale.no_start_date");
    await start();
    await recordPast(ctx, order.id).expect(204);
    expect(await ctx.prisma.unrecordedRetailSale.count({ where: { closedAt: null } })).toBe(0);
  });
});

/** « Commandes › À constater », telle que l'écran la lit. */
async function unconfirmed() {
  const { orders } = jsonBody<UnconfirmedDeliveriesView>(
    await staff().get("/admin/accounting/adjustments/unconfirmed-deliveries").expect(200),
  );
  return orders;
}

describe("un retrait que personne n'a noté", () => {
  /**
   * Régression : « À constater » ne montrait que les pros ; le retrait oublié
   * d'un particulier n'y apparaissait pas, et sa vente ne s'enregistrait jamais.
   */
  it("attend dans « À constater » ; constaté, la vente porte le jour prévu", async () => {
    await start();
    const buyer = await createUser(ctx.prisma, {
      auth0Sub: "auth0|retail-forgotten",
      firstName: "Camille",
      lastName: "Martin",
    });
    const order = await retailOrder(ctx, {
      buyerUserId: buyer.id,
      placedAt: PLACED,
      forDay: DELIVERY_DAY,
    });
    expect(await unconfirmed()).toEqual([]);
    await pay(ctx, order);
    expect(await unconfirmed()).toEqual([
      expect.objectContaining({
        orderId: order.id,
        companyId: null,
        companyName: "Camille Martin",
        serviceDay: DELIVERY_DAY,
        fulfillmentMethod: "pickup",
      }),
    ]);

    await staff()
      .post(`/admin/accounting/adjustments/orders/${order.id}/handover`)
      .set(INTENT_KEY, freshIntent())
      .send({ reasonCode: "scan_missed", reason: "", handedOverAt: null })
      .expect(201);
    await relayAll(ctx);

    expect(await unconfirmed()).toEqual([]);
    expect((await deskOf(order.id)).pastSale).toEqual({ refusal: null, entryDay: DELIVERY_DAY });
    await recordPast(ctx, order.id).expect(204);
    const sale = await saleOf(ctx, order.id);
    expect(sale?.settledOn.toISOString().slice(0, 10)).toBe(DELIVERY_DAY);
  });
});

describe("une commande qui n'a pas figé ses montants par taux", () => {
  it("s'enregistre quand ils se déduisent au centime ; reçu et facture sortent", async () => {
    await start();
    const order = await past({ lines: [{ sku: PASTRY, quantity: 1 }] }, (id) =>
      withoutTtcDetail(ctx, id),
    );
    expect((await deskOf(order.id)).pastSale?.refusal).toBeNull();
    await recordPast(ctx, order.id).expect(204);
    expect((await saleOf(ctx, order.id))?.amountsByRate).toEqual([
      { rate: 10, htCents: 306, vatCents: 31, ttcCents: 337 },
    ]);

    const receipt = await receiptOf(order.id);
    for (const said of ["PU HT", "3,06", "0,31", "3,37"]) {
      expect(receipt).toContain(said);
    }
    const invoice = await establishInvoice(order.id);
    expect(invoice).toMatchObject({ totalHtCents: 306, totalVatCents: 31, totalTtcCents: 337 });
    expect(invoice.documentKey).not.toBeNull();
  });

  it("se refuse à un centime près, et le dit à l'écran", async () => {
    await start();
    const order = await past({ lines: [{ sku: BREAD, quantity: 1 }] }, (id) =>
      withoutTtcDetail(ctx, id),
    );
    const refusal = await refusalOf(order.id);
    expect(refusal.code).toBe("accounting.past_retail_sale.not_deducible");
    expect((await deskOf(order.id)).pastSale).toEqual({
      refusal: refusal.message,
      entryDay: null,
    });
    expect(await saleOf(ctx, order.id)).toBeNull();
  });
});

describe("ce que le geste refuse", () => {
  it("d'après la date, pas livrée, remboursée en totalité, inconnue ; rien n'entre dans la file", async () => {
    await start();
    const recent = await retailOrder(ctx);
    expect((await refusalOf(recent.id)).code).toBe("accounting.past_retail_sale.after_start");
    const unpaid = await retailOrder(ctx, { placedAt: PLACED });
    expect((await refusalOf(unpaid.id)).code).toBe("accounting.past_retail_sale.unpaid");
    await pay(ctx, unpaid);
    expect((await refusalOf(unpaid.id)).code).toBe("accounting.past_retail_sale.unsettled");
    const refunded = await past();
    await dashboardRefund(ctx, refunded, "re_all", 2_100);
    expect((await refusalOf(refunded.id)).code).toBe("accounting.past_retail_sale.fully_refunded");
    await recordPast(ctx, "ord_inconnue").expect(404);

    expect(await ctx.prisma.retailSale.count()).toBe(0);
    expect(await ctx.prisma.unrecordedRetailSale.count()).toBe(0);
    expect((await stateOf(ctx)).unrecorded).toEqual([]);
  });
});
