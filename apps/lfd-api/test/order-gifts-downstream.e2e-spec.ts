/**
 * E2E des **cadeaux de commande, après la passation** : l'argent qui ne bouge
 * pas, la marchandise qui arrive
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C3, C7, C9).
 *
 * Chaque preuve d'argent compare deux commandes du même panier, avec et sans
 * cadeau : la galette à 5,5 %, le cidre à 20 %.
 */
import { Buffer } from "node:buffer";

import type { AdminOrderEstimateView } from "@lfd/backoffice-contracts";
import type request from "supertest";

import { invoiceDocumentLinesSchema } from "../src/invoicing/documents/infrastructure/invoice-document-json.js";
import { vatBreakdownSchema } from "../src/invoicing/invoice/infrastructure/invoice-json.schema.js";
import { MonthlyInvoicingReader } from "../src/lafoliecoffee/accounting/domain/ports/monthly-invoicing.reader.js";
import { pdfText } from "../src/lafoliecoffee/orders/domain/services/__tests__/pdf-text.js";
import { jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { handOver, pickupSite, type OrderSeed, type PlacedTestOrder } from "./order-factory.js";
import {
  accountCustomer,
  CIDER,
  createOffer,
  customer,
  GALETTE,
  giftDecor,
  linesOf,
  moneyOf,
  offerView,
  order as placedApart,
  amongLines,
  OTHER,
  staffOnly,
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
import { posePromotion, promotionTerms } from "./promotion-fixtures.js";
import {
  deliver,
  pay,
  saleOf,
  sellingEntity,
  setStart,
  threeRateLabels,
  today,
} from "./retail-sales-scene.js";
import {
  billableOf,
  bootShortfallCardScene,
  relayAll,
  resetScene,
  shortfallRequests,
  type CapturingMailer,
  type ScriptedRefunds,
} from "./shortfall-card-refund-scene.js";
import { SCENE_DELIVERY, windowAroundServiceDay } from "./shortfall-decision-scene.js";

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

/** Où le cadeau est rangé : à part, comme la passation l'écrit, ou parmi les lignes. */
type Form = "rangé à part" | "d'avant, parmi les lignes";
let form: Form = "rangé à part";

/** La vraie passation ; une commande d'avant y gagne sa forme. */
const order: typeof placedApart = async (...args) => {
  const placed = await placedApart(...args);
  const apart = await ctx.prisma.orderGift.count({ where: { orderId: placed.id } });
  if (form !== "rangé à part" && apart > 0) {
    await amongLines(ctx, placed.id);
  }
  return placed;
};

/** Le même panier passé deux fois : avant l'offre, puis avec elle. */
async function twins(
  seed: Partial<OrderSeed> = {},
): Promise<{ readonly plain: PlacedTestOrder; readonly gifted: PlacedTestOrder }> {
  const plain = await order(ctx, (await customer(ctx)).id, seed);
  await createOffer(ctx);
  const gifted = await order(ctx, (await customer(ctx)).id, seed);
  expect(await linesOf(ctx, plain.id)).not.toContain(`${CIDER}×3*`);
  expect(await linesOf(ctx, gifted.id)).toContain(`${CIDER}×3*`);
  return { plain, gifted };
}

const BASKET = [
  { sku: GALETTE, quantity: 3 },
  { sku: OTHER, quantity: 2 },
];

describe.each<Form>(["rangé à part", "d'avant, parmi les lignes"])("un cadeau %s", (one) => {
  beforeEach(() => {
    form = one;
  });

  describe("ce que paie le client ne bouge pas (C7)", () => {
    it("à la passation : totaux, TVA par taux, remise et port, aucun taux vide", async () => {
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

      const delivered = await twins({
        fulfillment: SCENE_DELIVERY.fulfillment,
        window: { start: null, end: "10:00" },
        lines: BASKET,
      });
      expect(await moneyOf(ctx, delivered.gifted.id)).toEqual(
        await moneyOf(ctx, delivered.plain.id),
      );
      // En retrait, aucun port ne porte le 20 % : le taux du cidre n'existe nulle part.
      const picked = await order(ctx, (await customer(ctx)).id, { lines: BASKET });
      const { ttcByRate, vatShares, discountCents } = await moneyOf(ctx, picked.id);
      expect(discountCents).toBeGreaterThan(0);
      expect(JSON.stringify([ttcByRate, vatShares])).not.toContain('"rate":20');
    });

    it("après révision, comme à la passation", async () => {
      const { plain, gifted } = await twins({ lines: BASKET });
      for (const placed of [plain, gifted]) {
        await pay(ctx, placed);
        await staff()
          .post(`/admin/orders/${placed.id}/revisions`)
          .send({
            expectedRevision: 0,
            fulfillmentMethod: "pickup",
            pickupAddressId: await pickupSite(ctx.prisma),
            requestedWindow: { start: "07:00", end: "08:00" },
            requestedDeliveryDate: serviceDay(),
            note: "",
            lines: [
              { sku: GALETTE, quantity: 2 },
              { sku: OTHER, quantity: 2 },
            ],
          })
          .expect(200);
      }

      expect(await linesOf(ctx, gifted.id)).toContain(`${CIDER}×2*`);
      expect(await moneyOf(ctx, gifted.id)).toEqual(await moneyOf(ctx, plain.id));
    });

    it("la vente est celle de la commande sans cadeau ; le reçu et la facture disent « offert », sans valeur", async () => {
      await setStart(ctx, await sellingEntity(ctx), today()).expect(204);
      const { plain, gifted } = await twins({ lines: BASKET });
      const papers = [];
      for (const placed of [plain, gifted]) {
        await pay(ctx, placed);
        await deliver(ctx, placed);
        papers.push(await papersOf(placed));
      }

      const [without, withGift] = papers;
      expect(withGift?.rates).toEqual(without?.rates);
      expect(withGift?.rates).toHaveLength(2);
      expect(without?.receipt).not.toContain("offert");
      expect(withGift?.receipt).toContain("offert");
      expect(withGift?.receipt).not.toContain("valeur");
      // Le tableau de TVA vient de la vente : aucun taux vide.
      expect(withGift?.receipt).not.toContain("20 %");

      expect(withGift?.invoiced.totalCents).toBe(without?.invoiced.totalCents);
      const { categories, ...totals } = vatBreakdownSchema.parse(withGift?.invoiced.vat);
      const { categories: known, ...expected } = vatBreakdownSchema.parse(without?.invoiced.vat);
      expect(totals).toEqual(expected);
      expect(categories.slice(0, -1)).toEqual(known);
      expect(categories.at(-1)).toMatchObject({ rate: 20, taxableBaseCents: 0, vatCents: 0 });
      const added = invoiceDocumentLinesSchema
        .parse(withGift?.invoiced.lines)
        .filter((line) => line.itemReference === CIDER);
      expect(added).toMatchObject([{ quantityThousandths: 3_000, amountCents: 0, note: "Offert" }]);
      expect(added[0]).not.toHaveProperty("grossUnitPriceMillicents");
      // Le bon de livraison, lui, porte le cidre : il est parti.
      const note = await ctx.prisma.deliveryNote.findFirstOrThrow({
        where: { orderId: gifted.id },
        include: { lines: true },
      });
      expect(note.lines.map((line) => line.sku)).toContain(CIDER);
    });

    /** Ce que les trois papiers disent, leurs numéros tus. */
    async function papersOf(placed: PlacedTestOrder) {
      const sale = await saleOf(ctx, placed.id);
      const receipt = await printed(staff().get(`/admin/orders/${placed.id}/recu.pdf`));
      await staff()
        .post(`/admin/accounting/orders/${placed.id}/retail-invoice`)
        .set(INTENT_KEY, freshIntent())
        .send({
          name: "Camille Martin",
          addressLines: ["3 rue de Boigne", "73000 Chambéry"],
          countryCode: "FR",
        })
        .expect(201);
      const invoice = await ctx.prisma.invoice.findFirstOrThrow({
        where: { orders: { some: { orderId: placed.id } } },
      });
      return {
        rates: sale?.amountsByRate as readonly unknown[],
        receipt: receipt.replaceAll(placed.orderNumber, "ORD"),
        invoiced: {
          totalCents: invoice.totalTtcCents,
          vat: invoice.vatBreakdown,
          lines: invoice.lines,
        },
      };
    }
  });

  /** Le texte d'un PDF : supertest n'en lit pas le corps tout seul. */
  async function printed(test: request.Test): Promise<string> {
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

  /** Au colisage : tout sorti du four, tout au sac sauf ce qu'on dit manquer. */
  async function packedShort(
    placed: PlacedTestOrder,
    missing: Readonly<Record<string, number>>,
  ): Promise<void> {
    await closePlan(ctx);
    await ctx.drain();
    for (const sku of [GALETTE, CIDER]) {
      expect(await completeLine(ctx, sku)).toBe(204);
    }
    await ctx.drain();
    const sheet = await sheetOf(ctx, placed.orderNumber);
    const bagged = sheet.lines
      .map((line) => ({ sku: line.sku, quantity: line.quantity - (missing[line.sku] ?? 0) }))
      .filter((line) => line.quantity > 0);
    expect(await bagLines(ctx, sheet, bagged)).toBe(204);
  }

  /** Le départ incomplet décidé : ce qui manque naît en reliquat. */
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

  describe("la marchandise arrive (fournil, colisage, retrait)", () => {
    it("la fiche d'atelier, la fiche de colisage et le bon remis portent les cidres", async () => {
      await createOffer(ctx);
      const placed = await order(ctx, (await customer(ctx)).id);
      await pay(ctx, placed);

      await packedShort(placed, {});

      expect((await worksheetLine(ctx, CIDER)).quantity).toBe(3);
      const sheet = await sheetOf(ctx, placed.orderNumber);
      expect(sheet.lines.map((line) => [line.sku, line.quantity])).toContainEqual([CIDER, 3]);
      expect(await closeOrder(ctx, placed.id)).toBe(204);
      await ctx.drain();
      const handover = await staff()
        .get(`/admin/handover/${await tokenOf(placed.id)}`)
        .expect(200);
      expect(JSON.stringify(handover.body)).toContain(CIDER);
      await handOver(ctx, placed);
      await relayAll(ctx);
      const note = await ctx.prisma.deliveryNote.findFirstOrThrow({
        where: { orderId: placed.id, status: "handed_over" },
        include: { lines: true },
      });
      expect(note.lines.find((line) => line.sku === CIDER)?.quantity).toBe(3);
    });

    async function tokenOf(orderId: string): Promise<string> {
      const { handoverToken } = await ctx.prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { handoverToken: true },
      });
      return handoverToken ?? "";
    }
  });

  describe("un manque (C3)", () => {
    it("deux cidres manquent : rien n'est remboursé, et aucun taux ne naît", async () => {
      await createOffer(ctx);
      const placed = await order(ctx, (await customer(ctx)).id);
      await pay(ctx, placed);
      const before = await moneyOf(ctx, placed.id);

      await packedShort(placed, { [CIDER]: 2 });
      await decided(placed);
      expect(await closeOrder(ctx, placed.id)).toBe(204);
      await ctx.drain();
      await handOver(ctx, placed);
      await relayAll(ctx);

      expect(await billableOf(ctx, placed.id)).toBe(before.totalCents);
      expect((await shortfallRequests(ctx, placed.id)).requests).toEqual([]);
      expect(refunds.issued).toEqual([]);
      const note = await ctx.prisma.deliveryNote.findFirstOrThrow({
        where: { orderId: placed.id },
      });
      expect(note.ttcByRate).toEqual(before.ttcByRate);
    });

    it("une galette manque : seule sa valeur est rendue", async () => {
      await createOffer(ctx);
      const placed = await order(ctx, (await customer(ctx)).id);
      await pay(ctx, placed);
      const { totalCents } = await moneyOf(ctx, placed.id);

      await packedShort(placed, { [GALETTE]: 1 });
      await decided(placed);
      expect(await closeOrder(ctx, placed.id)).toBe(204);
      await ctx.drain();
      await handOver(ctx, placed);
      await relayAll(ctx);

      expect(await billableOf(ctx, placed.id)).toBe((totalCents / 3) * 2);
    });
  });

  describe("le reliquat (C9)", () => {
    /** La transformation du reliquat d'un particulier, réglée à la boutique ou offerte. */
    async function convertParticular(backorderId: string, venue: "shop_till" | "offered") {
      const sent = {
        venue,
        ...(venue === "offered"
          ? { offer: { nature: "goodwill", note: "Le reste", notifyCustomer: false } }
          : {}),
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
      return staff()
        .post(`/admin/backorders/${backorderId}/convert`)
        .set(INTENT_KEY, freshIntent())
        .send({ ...sent, expectedTotalCents: quoted.amounts?.totalCents ?? -1 });
    }

    async function backorderOf(placed: PlacedTestOrder): Promise<string> {
      const { id } = await ctx.prisma.backorder.findUniqueOrThrow({
        where: { originOrderId: placed.id },
        select: { id: true },
      });
      return id;
    }

    it("une galette et deux cidres restent dus : le cidre repart à 0 €, sans seconde place", async () => {
      const offerId = await createOffer(ctx, { orderLimit: 1 });
      const placed = await order(ctx, (await customer(ctx)).id);
      await pay(ctx, placed);
      await packedShort(placed, { [GALETTE]: 1, [CIDER]: 2 });
      await decided(placed);

      const converted = await convertParticular(await backorderOf(placed), "shop_till");

      expect(converted.status).toBe(201);
      const { id } = jsonBody<{ id: string }>(converted);
      expect(await linesOf(ctx, id)).toEqual([`${GALETTE}×1`, `${CIDER}×2*`]);
      const { totalCents, ttcByRate } = await moneyOf(ctx, id);
      expect(totalCents).toBe(2_100);
      expect(JSON.stringify(ttcByRate)).not.toContain('"rate":20');
      expect((await offerView(ctx, offerId)).tally).toMatchObject({
        engagedOrders: 1,
        engagedGifts: 3,
        remainingOrders: 0,
      });
    });

    it("le cidre seul reste dû : une commande à 0 €, la ligne offerte seule", async () => {
      await createOffer(ctx);
      const placed = await order(ctx, (await customer(ctx)).id);
      await pay(ctx, placed);
      await packedShort(placed, { [CIDER]: 2 });
      await decided(placed);

      const converted = await convertParticular(await backorderOf(placed), "shop_till");

      expect(converted.status).toBe(201);
      const { id } = jsonBody<{ id: string }>(converted);
      expect(await linesOf(ctx, id)).toEqual([`${CIDER}×2*`]);
      expect((await moneyOf(ctx, id)).totalCents).toBe(0);
      // Elle se remet comme une autre, et n'enregistre ni vente ni remboursement.
      const { orderNumber } = await ctx.prisma.order.findUniqueOrThrow({ where: { id } });
      await deliver(ctx, { orderNumber });
      expect(await ctx.prisma.deliveryNote.count({ where: { orderId: id } })).toBe(1);
      expect(refunds.issued).toEqual([]);
    });
  });

  it("un pro au compte : la facture du mois lit les mêmes montants, et les 2 cidres remis sur 3", async () => {
    await staffOnly(ctx);
    const buyer = await accountCustomer(ctx);
    const place = () =>
      order(ctx, buyer.id, {
        companyId: buyer.companyId,
        settlement: "account",
        forDay: SERVICE_DAY,
      });
    const plain = await place();
    await createOffer(ctx, { audience: "pro" });
    const gifted = await place();
    await packedShort(gifted, { [CIDER]: 1 });
    await decided(gifted);
    expect(await closeOrder(ctx, gifted.id)).toBe(204);
    await ctx.drain();
    for (const placed of [plain, gifted]) {
      await handOver(ctx, placed);
    }
    await relayAll(ctx);

    const { from, to } = windowAroundServiceDay();
    const orders = await ctx.app
      .get(MonthlyInvoicingReader, { strict: false })
      .uninvoicedOrders(from, to);
    const billed = (orderId: string) => {
      const frozen = orders.find((one) => one.orderId === orderId)?.frozen;
      return { lines: frozen?.lines ?? [], total: frozen?.totalCents, vat: frozen?.vatShares };
    };

    const { lines, ...amounts } = billed(gifted.id);
    const { lines: paid, ...expected } = billed(plain.id);
    expect(amounts).toEqual(expected);
    expect(lines.filter((line) => line.gift !== true)).toEqual(paid);
    expect(lines.map((line) => [line.sku, line.quantity, line.lineTotalCents > 0])).toEqual([
      [GALETTE, 3, true],
      [CIDER, 2, false],
    ]);
    expect(await billableOf(ctx, gifted.id)).toBe(await billableOf(ctx, plain.id));
  });
});
