/**
 * E2E du **reçu d'une vente à un particulier**
 * (`documentation/comptabilite/facturation/plan-factures-des-particuliers.md`,
 * § 2.3) : la commande passe, s'encaisse et se livre par les vrais chemins, puis
 * le PDF se télécharge par ses deux routes.
 *
 * Ce que seul l'e2e prouve : les articles relus en base retombent sur la vente
 * à un et trois taux, le mur `placed_by_user_id` dans la requête, et l'accord
 * entre `receiptAvailable` et le téléchargement.
 */
import { Buffer } from "node:buffer";

import {
  type AdminOrderView,
  type CustomerOrderDetailView,
  orderRatesAmountsSchema,
  type SetLoyaltySettingsPayload,
} from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";
import type request from "supertest";

import { ConvertLoyaltyPointsCommand } from "../src/lafoliecoffee/loyalty/application/commands/convert-loyalty-points.command.js";
import { pdfText } from "../src/lafoliecoffee/orders/domain/services/__tests__/pdf-text.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createGuest, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import type { OrderSeed, PlacedTestOrder } from "./order-factory.js";
import { STAFF } from "./production-day-fixture.js";
import { posePromotion, promotionTerms } from "./promotion-fixtures.js";
import {
  BREAD,
  dashboardRefund,
  deliver,
  JUICE,
  PASTRY,
  pay,
  retailOrder,
  saleOf,
  sellingEntity,
  setStart,
  threeRateLabels,
  today,
} from "./retail-sales-scene.js";
import {
  bootShortfallCardScene,
  resetScene,
  type CapturingMailer,
  type ScriptedRefunds,
} from "./shortfall-card-refund-scene.js";
import { SCENE_DELIVERY } from "./shortfall-decision-scene.js";

const BUYER = "auth0|receipt-buyer";
const LOYALTY: SetLoyaltySettingsPayload = {
  pointsPerStep: 1_000,
  stepValueCents: 500,
  openToPublic: true,
  openToPro: false,
  voucherValidityDays: 365,
  welcomeBonusPoints: null,
};

let ctx: E2eContext;
let mailer: CapturingMailer;
let refunds: ScriptedRefunds;
let buyerId: string;

beforeAll(async () => {
  ({ ctx, mailer, refunds } = await bootShortfallCardScene());
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await resetScene(ctx, mailer, refunds);
  await threeRateLabels(ctx);
  buyerId = (await createUser(ctx.prisma, { auth0Sub: BUYER })).id;
  await setStart(ctx, await sellingEntity(ctx), today()).expect(204);
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(STAFF);

/** Le corps brut : supertest ne lit pas un PDF tout seul. */
function raw(test: request.Test): request.Test {
  return test.buffer(true).parse((res, callback) => {
    const chunks: Buffer[] = [];
    res.on("data", (chunk: Buffer) => chunks.push(chunk));
    res.on("end", () => {
      callback(null, Buffer.concat(chunks));
    });
  });
}

async function printed(test: request.Test): Promise<string> {
  const response = await raw(test).expect(200);
  expect(response.headers["content-type"]).toContain("application/pdf");
  expect(response.headers["content-disposition"]).toMatch(/attachment.*recu\.pdf/u);
  const body: unknown = response.body;
  return pdfText(Buffer.isBuffer(body) ? body : Buffer.alloc(0));
}

const mine = (orderId: string, sub = BUYER) => ctx.asSub(sub).get(`/orders/${orderId}/recu.pdf`);
const staffReceipt = (orderId: string) => staff().get(`/admin/orders/${orderId}/recu.pdf`);

async function detailOf(orderId: string): Promise<CustomerOrderDetailView> {
  return jsonBody<CustomerOrderDetailView>(
    await ctx.asSub(BUYER).get(`/orders/${orderId}`).expect(200),
  );
}

async function sheetOf(orderId: string): Promise<AdminOrderView> {
  return jsonBody<AdminOrderView>(await staff().get(`/admin/orders/${orderId}`).expect(200));
}

async function sold(over: Partial<OrderSeed> = {}): Promise<PlacedTestOrder> {
  const order = await retailOrder(ctx, { buyerUserId: buyerId, ...over });
  await pay(ctx, order);
  await deliver(ctx, order);
  expect(await saleOf(ctx, order.id)).not.toBeNull();
  return order;
}

/** Des centimes comme le papier les écrit. */
const euros = (cents: number): string => (cents / 100).toFixed(2).replace(".", ",");

describe("le papier", () => {
  it("un taux : le même reçu pour le client et pour l'équipe, annoncé sur la commande", async () => {
    const order = await retailOrder(ctx, { buyerUserId: buyerId });
    await pay(ctx, order);
    expect((await detailOf(order.id)).receiptAvailable).toBe(false);
    expect((await sheetOf(order.id)).receiptAvailable).toBe(false);
    await deliver(ctx, order);
    expect((await detailOf(order.id)).receiptAvailable).toBe(true);
    expect((await sheetOf(order.id)).receiptAvailable).toBe(true);

    const text = await printed(mine(order.id));
    for (const said of [order.orderNumber, "Retirée le", "19,90", "1,10", "21,00", "SIREN"]) {
      expect(text).toContain(said);
    }
    expect(await printed(staffReceipt(order.id))).toBe(text);
  });

  it("trois taux, une remise et un port : chaque taux est celui de la vente", async () => {
    await ctx.prisma.deliveryZone.create({
      data: { postalPrefixes: ["73150"], label: "Val d'Isère", feeMode: "amount", feeValue: 500 },
    });
    await posePromotion(
      staff(),
      promotionTerms({
        effect: { kind: "percent_off", value: 1_500 },
        fulfillment: { kind: "basket", pickup: "all", delivery: "all" },
      }),
    );
    await threeRateLabels(ctx);
    const order = await sold({
      fulfillment: SCENE_DELIVERY.fulfillment,
      window: { start: null, end: "10:00" },
      lines: [BREAD, PASTRY, JUICE].map((sku) => ({ sku, quantity: 3 })),
    });
    const text = await printed(mine(order.id));
    const sale = await saleOf(ctx, order.id);
    const terms = await ctx.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(text).toContain("Livrée le");
    expect(text).toContain("Livraison");
    expect(text).toContain(`- ${euros(terms.discountTtcCents ?? 0)}`);
    const rates = orderRatesAmountsSchema.parse(sale?.amountsByRate);
    expect(rates).toHaveLength(3);
    for (const part of rates) {
      expect(text).toContain(euros(part.htCents));
      expect(text).toContain(euros(part.vatCents));
    }
  });

  it("un bon de fidélité : le total est le net payé par carte", async () => {
    await staff().put("/admin/loyalty/settings").send(LOYALTY).expect(204);
    await staff()
      .post("/admin/loyalty/adjustments")
      .set(INTENT_KEY, freshIntent())
      .send({ holderKind: "user", holderId: buyerId, points: 1_000, reason: "reprise" })
      .expect(204);
    const voucherId = await ctx.app
      .get(CommandBus)
      .execute<ConvertLoyaltyPointsCommand, string>(
        new ConvertLoyaltyPointsCommand("user", buyerId, buyerId, 1, null),
      );
    const text = await printed(mine((await sold({ voucherId })).id));
    for (const said of ["Bon de fidélité", "- 5,00", "16,00"]) {
      expect(text).toContain(said);
    }
  });

  it("un remboursement partiel fait après coup, puis annulé, paraît au tirage suivant", async () => {
    const order = await sold();
    expect(await printed(mine(order.id))).not.toContain("Net payé");
    await dashboardRefund(ctx, order, "re_back", 700);
    const refunded = await printed(mine(order.id));
    for (const said of ["Remboursement du", "- 7,00", "Net payé", "14,00"]) {
      expect(refunded).toContain(said);
    }
    await dashboardRefund(ctx, order, "re_back", 700, "failed");
    const back = await printed(mine(order.id));
    expect(back).toContain("Remboursement annulé le");
    expect(back).not.toContain("14,00");
  });

  /**
   * Aucun geste n'ouvre plus un second envoi : une commande d'avant le reliquat
   * en porte deux. Ses bons s'écrivent donc ici, comme pour la vente.
   */
  it("deux bons remis : la somme des bons ; un bon sans ses articles est refusé", async () => {
    const order = await retailOrder(ctx, {
      buyerUserId: buyerId,
      lines: [{ sku: BREAD, quantity: 2 }],
    });
    await deliver(ctx, order);
    const addLine = await splitInTwoNotes(order.id);
    await pay(ctx, order);
    expect(await saleOf(ctx, order.id)).toMatchObject({ ttcCents: 4_200, vatCents: 220 });

    const refusal = await mine(order.id).expect(409);
    expect(JSON.stringify(refusal.body)).toContain("ne peut pas être établi");
    await addLine();
    const text = await printed(mine(order.id));
    expect(text).toContain("42,00");
    expect(text).toContain("39,80");
    expect(text).toContain("2,20");
  });

  /** Deux bons d'un pain chacun ; rend de quoi écrire l'article du second. */
  async function splitInTwoNotes(orderId: string): Promise<() => Promise<unknown>> {
    const { lines, ...first } = await ctx.prisma.deliveryNote.findFirstOrThrow({
      where: { orderId },
      include: { lines: true },
    });
    const [line] = lines;
    if (line === undefined) {
      throw new TypeError("Le bon de la commande porte son article.");
    }
    const half = {
      subtotalCents: 1_990,
      vatCents: 110,
      totalCents: 2_100,
      vatShares: [{ rate: 5.5, amountCents: 110 }],
      ttcByRate: [{ rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 }],
    };
    const single = { quantity: 1, lineTotalCents: 1_990, lineTotalTtcCents: 2_100 };
    await ctx.prisma.deliveryNote.update({ where: { id: first.id }, data: half });
    await ctx.prisma.deliveryNoteLine.update({ where: { id: line.id }, data: single });
    await ctx.prisma.deliveryNote.create({
      data: {
        ...half,
        id: "note_2",
        orderId,
        rank: 2,
        number: `${first.number}-2`,
        status: "handed_over",
        plannedAt: first.plannedAt,
        preparedAt: first.preparedAt,
        handedOverAt: first.handedOverAt,
        receivedOn: first.receivedOn,
        serviceDay: first.receivedOn,
        discountCents: 0,
        voucherDiscountCents: 0,
        deliveryFeeCents: 0,
        lateFeeCents: 0,
        vatMethod: "exact_ht",
        discountTtcCents: 0,
        voucherTtcCents: 0,
        deliveryFeeTtcCents: 0,
      },
    });
    await ctx.prisma.$executeRaw`
      UPDATE "public"."orders" SET "ttc_by_rate" = NULL,
             "billable_vat_cents" = 220, "billable_subtotal_cents" = 3980,
             "billable_vat_shares" = '[{"rate":5.5,"amountCents":220}]'::jsonb
       WHERE "id" = ${orderId}`;
    return () =>
      ctx.prisma.deliveryNoteLine.create({
        data: {
          ...single,
          id: "note_line_2",
          noteId: "note_2",
          sku: line.sku,
          productName: line.productName,
          unitPriceMillicents: line.unitPriceMillicents,
          vatRate: line.vatRate,
          unitPriceTtcCents: line.unitPriceTtcCents,
          pickupDiscountEligible: line.pickupDiscountEligible,
        },
      });
  }
});

describe("qui le lit", () => {
  it("jamais un autre client : le même 404 que pour une commande sans vente", async () => {
    const order = await sold();
    await createUser(ctx.prisma, { auth0Sub: "auth0|receipt-other" });
    const waiting = await retailOrder(ctx, { buyerUserId: buyerId });
    const other = await mine(order.id, "auth0|receipt-other").expect(404);
    const absent = await mine(waiting.id).expect(404);
    const said = (body: unknown) => {
      const { code, message } = body as { code?: unknown; message?: unknown };
      return { code, message };
    };
    expect(said(other.body)).toEqual(said(absent.body));
    expect(said(other.body).message).toBe("Commande introuvable.");
  });

  it("un invité n'a pas de route ; l'équipe lit son reçu", async () => {
    const guest = await createGuest(ctx.prisma, { email: "invite@test.fr" });
    const order = await sold({ buyerUserId: guest.id });
    await ctx.http().get(`/orders/${order.id}/recu.pdf`).expect(401);
    await ctx.http().get(`/admin/orders/${order.id}/recu.pdf`).expect(401);
    await mine(order.id).expect(404);
    expect(await printed(staffReceipt(order.id))).toContain(order.orderNumber);
  });

  it("une commande pro n'en a pas : refusée des deux côtés, et rien ne l'annonce", async () => {
    const company = await createCompany(ctx.prisma);
    await attachTo(ctx.prisma, buyerId, company.id);
    const order = await retailOrder(ctx, {
      buyerUserId: buyerId,
      companyId: company.id,
      settlement: "card",
    });
    await pay(ctx, order);
    await deliver(ctx, order);
    await mine(order.id).expect(404);
    const refusal = await staffReceipt(order.id).expect(404);
    expect(JSON.stringify(refusal.body)).toContain("pas celle d'un particulier");
    expect(await detailOf(order.id)).not.toHaveProperty("receiptAvailable");
    expect(await sheetOf(order.id)).not.toHaveProperty("receiptAvailable");
  });

  it("sans vente, l'équipe lit pourquoi ; une commande inconnue est introuvable", async () => {
    const order = await retailOrder(ctx, { buyerUserId: buyerId });
    const refusal = await staffReceipt(order.id).expect(404);
    expect(JSON.stringify(refusal.body)).toContain("pas encore payée");
    await staffReceipt("ord_inconnue").expect(404);
    await mine("ord_inconnue").expect(404);
  });
});
