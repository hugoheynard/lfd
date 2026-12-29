/**
 * E2E des **ventes aux particuliers**
 * (`documentation/comptabilite/facturation/plan-factures-des-particuliers.md`,
 * § 2.1, § 2.2) : une commande en ligne payée et livrée devient une vente, par
 * la vraie boîte d'envoi.
 *
 * Ce que seul le vrai SQL prouve : la vente égale au payé sous ses CHECK, une
 * seule vente sous des passages concurrents, l'immuabilité, le gel du solde, et
 * les mouvements que l'argent du bloc `payment` appelle. Jours relatifs.
 */
import type { SetLoyaltySettingsPayload } from "@lfd/contracts";
import type { AdminOrderEstimateView } from "@lfd/backoffice-contracts";
import { CommandBus } from "@nestjs/cqrs";

import { RecordRetailSaleCommand } from "../src/lafoliecoffee/accounting/retail-sales/application/commands/record-retail-sale.command.js";
import { ConvertLoyaltyPointsCommand } from "../src/lafoliecoffee/loyalty/application/commands/convert-loyalty-points.command.js";
import { CardRefunds } from "../src/payment/channels/requests/index.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { E2E_CARD_ACCOUNT } from "./card-payments.js";
import { billOutside } from "./billed-outside-order.js";
import { daysAgo, jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import { createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { pickupSite } from "./order-factory.js";
import { STAFF } from "./production-day-fixture.js";
import { posePromotion, promotionTerms } from "./promotion-fixtures.js";
import {
  billingOf,
  BREAD,
  dashboardRefund,
  deliver,
  JUICE,
  PASTRY,
  pay,
  retailOrder,
  retry,
  saleOf,
  sellingEntity,
  setStart,
  stateOf,
  threeRateLabels,
  today,
} from "./retail-sales-scene.js";
import {
  bootShortfallCardScene,
  departIncomplete,
  paidCardShortfall,
  refundSettles,
  relayAll,
  resetScene,
  shortfallRequests,
  type CapturingMailer,
  type ScriptedRefunds,
} from "./shortfall-card-refund-scene.js";
import { SCENE_DELIVERY } from "./shortfall-decision-scene.js";

const LOYALTY: SetLoyaltySettingsPayload = {
  pointsPerStep: 1_000,
  stepValueCents: 500,
  openToPublic: true,
  openToPro: false,
  voucherValidityDays: 365,
  welcomeBonusPoints: null,
};

let ctx: E2eContext;
let issued: string[];
let mailer: CapturingMailer;
let refunds: ScriptedRefunds;

beforeAll(async () => {
  ({ ctx, issued, mailer, refunds } = await bootShortfallCardScene());
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await resetScene(ctx, mailer, refunds);
  issued.splice(0);
  await threeRateLabels(ctx);
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(STAFF);

/** La société prête, sa date de départ posée aujourd'hui. */
async function started(): Promise<string> {
  const id = await sellingEntity(ctx);
  await setStart(ctx, id, today()).expect(204);
  return id;
}

/** La vente de la commande, égale à son solde au centime, TVA comprise. */
async function expectSaleEqualsBilling(orderId: string) {
  const sale = await saleOf(ctx, orderId);
  const order = await billingOf(ctx, orderId);
  expect(sale).toMatchObject({
    ttcCents: order.billableTotalCents,
    vatCents: order.billableVatCents,
    paymentAccounts: [E2E_CARD_ACCOUNT],
  });
  return { sale, order };
}

describe("la vente vaut ce que le client a payé", () => {
  it("un taux : 21,00 € payés, 19,90 € HT et 1,10 € de TVA", async () => {
    const entityId = await started();
    const order = await retailOrder(ctx);
    await pay(ctx, order);
    expect(await saleOf(ctx, order.id)).toBeNull();
    await deliver(ctx, order);

    const { sale } = await expectSaleEqualsBilling(order.id);
    expect(sale).toMatchObject({
      orderNumber: order.orderNumber,
      legalEntityId: entityId,
      htCents: 1_990,
      vatCents: 110,
      ttcCents: 2_100,
      amountsByRate: [{ rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 }],
      absorbedRefundIds: [],
      movements: [],
    });
    expect((await stateOf(ctx)).entities).toEqual([
      expect.objectContaining({ startsOn: today(), startLocked: true, hasLedgerExport: true }),
    ]);
  });

  it("trois taux, une remise et un port, remise avant d'être payée", async () => {
    await started();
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
    const order = await retailOrder(ctx, {
      fulfillment: SCENE_DELIVERY.fulfillment,
      window: { start: null, end: "10:00" },
      lines: [BREAD, PASTRY, JUICE].map((sku) => ({ sku, quantity: 3 })),
    });
    await deliver(ctx, order);
    expect(await saleOf(ctx, order.id)).toBeNull();
    await pay(ctx, order);

    const { sale, order: row } = await expectSaleEqualsBilling(order.id);
    expect(sale?.amountsByRate).toEqual(row.ttcByRate);
    expect(sale?.amountsByRate).toHaveLength(3);
    const terms = await ctx.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(terms.discountTtcCents).toBeGreaterThan(0);
    expect(terms.deliveryFeeTtcCents).toBeGreaterThan(0);
  });

  it("un bon de fidélité : la vente est le net payé par carte", async () => {
    await started();
    await staff().put("/admin/loyalty/settings").send(LOYALTY).expect(204);
    const user = await createUser(ctx.prisma, { auth0Sub: "auth0|retail-voucher" });
    await staff()
      .post("/admin/loyalty/adjustments")
      .set(INTENT_KEY, freshIntent())
      .send({ holderKind: "user", holderId: user.id, points: 1_000, reason: "reprise" })
      .expect(204);
    const voucherId = await ctx.app
      .get(CommandBus)
      .execute<ConvertLoyaltyPointsCommand, string>(
        new ConvertLoyaltyPointsCommand("user", user.id, user.id, 1, null),
      );
    const order = await retailOrder(ctx, { buyerUserId: user.id, voucherId });
    await pay(ctx, order);
    await deliver(ctx, order);
    expect((await expectSaleEqualsBilling(order.id)).sale?.ttcCents).toBe(1_600);
  });

  /**
   * Aucun geste n'ouvre plus un second envoi : une commande d'avant le
   * reliquat en porte deux. Ses bons s'écrivent donc ici, et la commande perd
   * son propre détail — seule la somme des bons peut rendre la vente.
   */
  it("deux bons de livraison : la somme des bons, taux par taux", async () => {
    await started();
    const order = await retailOrder(ctx, { lines: [{ sku: BREAD, quantity: 2 }] });
    await deliver(ctx, order);
    const first = await ctx.prisma.deliveryNote.findFirstOrThrow({ where: { orderId: order.id } });
    const half = {
      subtotalCents: 1_990,
      vatCents: 110,
      totalCents: 2_100,
      vatShares: [{ rate: 5.5, amountCents: 110 }],
      ttcByRate: [{ rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 }],
    };
    await ctx.prisma.deliveryNote.update({ where: { id: first.id }, data: half });
    await ctx.prisma.deliveryNote.create({
      data: {
        ...half,
        id: "note_2",
        orderId: order.id,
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
    const { billableVatCents } = await billingOf(ctx, order.id);
    await ctx.prisma.$executeRaw`
      UPDATE "public"."orders" SET "ttc_by_rate" = NULL,
             "billable_vat_cents" = 220, "billable_subtotal_cents" = 3980,
             "billable_vat_shares" = '[{"rate":5.5,"amountCents":220}]'::jsonb
       WHERE "id" = ${order.id}`;
    expect(billableVatCents).toBe(219);
    await pay(ctx, order);
    expect((await expectSaleEqualsBilling(order.id)).sale?.amountsByRate).toEqual([
      { rate: 5.5, htCents: 3_980, vatCents: 220, ttcCents: 4_200 },
    ]);
  });
});

describe("les remboursements", () => {
  it("partiel, puis le reste : la vente revient à zéro taux par taux", async () => {
    await started();
    const order = await retailOrder(ctx, {
      lines: [BREAD, PASTRY, JUICE].map((sku) => ({ sku, quantity: 1 })),
    });
    await pay(ctx, order);
    await deliver(ctx, order);
    const total = (await billingOf(ctx, order.id)).totalCents;
    await dashboardRefund(ctx, order, "re_part", 1_001);
    await dashboardRefund(ctx, order, "re_rest", total - 1_001);

    const sale = await saleOf(ctx, order.id);
    expect(sale?.movements.map((one) => [one.kind, one.ttcCents, one.paymentAccount])).toEqual([
      ["refund", 1_001, E2E_CARD_ACCOUNT],
      ["refund", total - 1_001, E2E_CARD_ACCOUNT],
    ]);
    const sum = (field: "htCents" | "vatCents") =>
      (sale?.movements ?? []).reduce((all, one) => all + one[field], 0);
    expect([sum("htCents"), sum("vatCents")]).toEqual([sale?.htCents, sale?.vatCents]);
  });

  it("réussi puis échoué : l'annulation rend les montants exacts, au même compte", async () => {
    await started();
    const order = await retailOrder(ctx);
    await pay(ctx, order);
    await deliver(ctx, order);
    await dashboardRefund(ctx, order, "re_back", 700);
    await dashboardRefund(ctx, order, "re_back", 700, "failed");

    const [taken, back, ...others] = (await saleOf(ctx, order.id))?.movements ?? [];
    expect(others).toEqual([]);
    expect([taken?.kind, back?.kind]).toEqual(["refund", "cancellation"]);
    expect(back).toMatchObject({
      refundId: taken?.refundId,
      amountsByRate: taken?.amountsByRate,
      paymentAccount: taken?.paymentAccount,
    });
  });

  it("partiel avant la livraison : la vente entière, et son mouvement aussitôt", async () => {
    await started();
    const order = await retailOrder(ctx);
    await pay(ctx, order);
    await dashboardRefund(ctx, order, "re_early", 500);
    await deliver(ctx, order);
    const sale = await saleOf(ctx, order.id);
    expect(sale?.ttcCents).toBe(2_100);
    expect(sale?.movements.map((one) => one.ttcCents)).toEqual([500]);
  });

  it("total avant la livraison : pas de vente ; s'il échoue ensuite, elle s'enregistre", async () => {
    await started();
    const order = await retailOrder(ctx);
    await pay(ctx, order);
    await deliverRefunded(order);
    expect(await saleOf(ctx, order.id)).toBeNull();
    expect((await stateOf(ctx)).unrecorded).toEqual([]);
    await dashboardRefund(ctx, order, "re_total", 2_100, "failed");
    expect(await saleOf(ctx, order.id)).toMatchObject({ ttcCents: 2_100, movements: [] });
  });

  async function deliverRefunded(order: Awaited<ReturnType<typeof retailOrder>>): Promise<void> {
    await dashboardRefund(ctx, order, "re_total", 2_100);
    await deliver(ctx, order);
  }

  it("l'ajustement d'avant la vente est absorbé, celui d'après est un mouvement", async () => {
    await started();
    const drawn = await paidCardShortfall(ctx, issued, "individual", 3);
    await departIncomplete(ctx, drawn);
    // Le solde baisse avant que le reste soit demandé : selon que la demande est
    // déjà écrite quand la vente se juge, la raison est l'une ou l'autre.
    expect(await saleOf(ctx, drawn.id)).toBeNull();
    expect((await stateOf(ctx)).unrecorded).toEqual([
      expect.objectContaining({
        orderId: drawn.id,
        reason: expect.stringMatching(/^(money_mismatch|refund_pending)$/u) as string,
      }),
    ]);
    await retry(ctx, drawn.id).expect(200);
    expect((await stateOf(ctx)).unrecorded).toEqual([
      expect.objectContaining({ orderId: drawn.id, reason: "refund_pending" }),
    ]);
    const { requests, payments } = await shortfallRequests(ctx, drawn.id);
    await refundSettles(ctx, refunds.forRequest(requests[0]?.id ?? ""));

    const { sale } = await expectSaleEqualsBilling(drawn.id);
    expect(sale?.absorbedRefundIds).toHaveLength(1);
    expect(sale?.movements).toEqual([]);
    expect((await stateOf(ctx)).unrecorded).toEqual([]);

    const later = await ctx.app.get(UnitOfWork).run(() =>
      ctx.app.get(CardRefunds).requestAmount({
        paymentId: payments[0]?.id ?? "",
        amountCents: 200,
        nature: "adjustment",
        reason: "revision",
        requestedBy: null,
      }),
    );
    await relayAll(ctx);
    await refundSettles(ctx, refunds.forRequest(later.requestId));
    expect((await saleOf(ctx, drawn.id))?.movements).toEqual([
      expect.objectContaining({ kind: "refund", ttcCents: 200 }),
    ]);
  });
});

describe("ce qui ne s'enregistre pas", () => {
  it.each([["shop_till"], ["third_party_app"], ["billed_outside"]] as const)(
    "réglée ailleurs (%s) : ni vente, ni ligne à reprendre",
    async (venue) => {
      await started();
      const settlement =
        venue === "shop_till"
          ? { venue }
          : { venue: "third_party_app", appName: "Une application de passage" };
      const basket = {
        buyerUserId: (await createUser(ctx.prisma, { auth0Sub: `auth0|${venue}` })).id,
        settlement,
        fulfillmentMethod: "pickup",
        pickupAddressId: await pickupSite(ctx.prisma),
        requestedDeliveryDate: serviceDay(),
        requestedWindow: { start: "07:00", end: "08:00" },
        note: "",
        lines: [{ sku: BREAD, quantity: 1 }],
      };
      const route = "/admin/counter/particular-orders";
      const seen = jsonBody<AdminOrderEstimateView>(
        await staff().post(`${route}/estimate`).send(basket).expect(200),
      );
      const { id } = jsonBody<{ id: string }>(
        await staff()
          .post(route)
          .set(INTENT_KEY, freshIntent())
          .send({ ...basket, expectedTotalCents: seen.amounts?.totalCents })
          .expect(201),
      );
      // Aucune passation ne crée encore ce lieu : l'aide de test le pose.
      if (venue === "billed_outside") {
        await billOutside(ctx, id);
      }
      const row = await ctx.prisma.order.findUniqueOrThrow({ where: { id } });
      await deliver(ctx, row);
      expect(await saleOf(ctx, id)).toBeNull();
      expect(await ctx.prisma.unrecordedRetailSale.count()).toBe(0);
    },
  );

  it("passée avant la date de départ : le cabinet a pu la compter", async () => {
    await started();
    const order = await retailOrder(ctx, { placedAt: new Date(daysAgo(1)) });
    await pay(ctx, order);
    await deliver(ctx, order);
    expect(await saleOf(ctx, order.id)).toBeNull();
    expect((await stateOf(ctx)).unrecorded).toEqual([]);
  });
});

describe("la date de départ", () => {
  it("se refuse avant le premier fichier d'export, dans le passé, et après une vente", async () => {
    const id = await sellingEntity(ctx, false);
    const early = await setStart(ctx, id, today()).expect(409);
    expect(JSON.stringify(early.body)).toContain("premier fichier");
    await ctx.reset();
    await threeRateLabels(ctx);

    const ready = await sellingEntity(ctx);
    const yesterday = new Date(daysAgo(1)).toISOString().slice(0, 10);
    await setStart(ctx, ready, yesterday).expect(409);
    await setStart(ctx, "le_inconnue", today()).expect(404);
    await setStart(ctx, ready, today()).expect(204);
    await setStart(ctx, ready, null).expect(204);
    await setStart(ctx, ready, today()).expect(204);
    const order = await retailOrder(ctx);
    await pay(ctx, order);
    await deliver(ctx, order);
    await setStart(ctx, ready, null).expect(409);
    await expect(
      ctx.prisma.retailSalesStart.update({
        where: { legalEntityId: ready },
        data: { startsOn: null },
      }),
    ).rejects.toThrow(/retail_sales_start_frozen/u);
  });

  it("soldée avant la date : à reprendre une fois la date posée, et « Réessayer » l'enregistre", async () => {
    const id = await sellingEntity(ctx);
    const order = await retailOrder(ctx);
    await pay(ctx, order);
    await deliver(ctx, order);
    expect((await stateOf(ctx)).unrecorded).toEqual([]);
    await setStart(ctx, id, today()).expect(204);
    expect((await stateOf(ctx)).unrecorded).toEqual([
      expect.objectContaining({ orderNumber: order.orderNumber, reason: "no_start_date" }),
    ]);
    const answer = await retry(ctx, order.id).expect(200);
    expect(jsonBody<unknown>(answer)).toEqual({ outcome: "recorded", message: null });
    expect((await stateOf(ctx)).unrecorded).toEqual([]);
    await retry(ctx, "ord_inconnue").expect(404);
  });
});

describe("une seule vente, figée", () => {
  it("passages concurrents puis rejoués : une vente, un mouvement par remboursement", async () => {
    const id = await sellingEntity(ctx);
    const order = await retailOrder(ctx);
    await pay(ctx, order);
    await dashboardRefund(ctx, order, "re_race", 300);
    await deliver(ctx, order);
    await setStart(ctx, id, today()).expect(204);
    const bus = ctx.app.get(CommandBus);
    const pass = () => bus.execute(new RecordRetailSaleCommand(order.id));
    await Promise.all([pass(), pass(), pass(), pass()]);
    await pass();
    expect(await ctx.prisma.retailSale.count()).toBe(1);
    expect(await ctx.prisma.retailSaleMovement.count()).toBe(1);
  });

  it("la base refuse de la modifier, de l'effacer, et de corriger le solde qu'elle compte", async () => {
    await started();
    const order = await retailOrder(ctx);
    await pay(ctx, order);
    await deliver(ctx, order);
    await dashboardRefund(ctx, order, "re_1", 100);
    const where = { orderId: order.id };
    await expect(
      ctx.prisma.retailSale.update({ where, data: { paymentAccounts: ["autre"] } }),
    ).rejects.toThrow(/retail_sale_immutable/u);
    await expect(ctx.prisma.retailSaleMovement.deleteMany()).rejects.toThrow(
      /retail_sale_immutable/u,
    );
    await expect(
      ctx.prisma.order.update({ where: { id: order.id }, data: { billableTotalCents: 1 } }),
    ).rejects.toThrow(/engagés/u);
  });

  it("la base refuse une vente dont les montants par taux ne font pas le total, ou sans compte", async () => {
    const order = await retailOrder(ctx);
    const row = {
      id: "sale_x",
      orderId: order.id,
      orderNumber: order.orderNumber,
      legalEntityId: "le_x",
      settledOn: new Date(daysAgo(0)),
      htCents: 1_990,
      vatCents: 110,
      ttcCents: 2_100,
      amountsByRate: [{ rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 }],
      paymentAccounts: [E2E_CARD_ACCOUNT],
      absorbedRefundIds: [],
      recordedAt: new Date(daysAgo(0)),
    };
    const create = (over: object) => ctx.prisma.retailSale.create({ data: { ...row, ...over } });
    await expect(create({ htCents: 1_991, vatCents: 109 })).rejects.toThrow(/retail_sale_amounts/u);
    await expect(create({ amountsByRate: [] })).rejects.toThrow(/retail_sale_amounts/u);
    await expect(create({ paymentAccounts: [] })).rejects.toThrow(/retail_sale_payment_accounts/u);
  });
});
