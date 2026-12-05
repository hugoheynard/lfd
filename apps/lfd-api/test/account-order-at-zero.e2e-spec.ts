/**
 * E2E de la **commande au compte à zéro** (plan
 * `documentation/comptabilite/facturation/plan-commandes-a-zero-et-offertes.md`,
 * § 2.1, lot Z1).
 *
 * Ce que seul le vrai SQL prouve : une commande ramenée à zéro par une remise
 * et voulue au compte entre dans la facture du mois, reçoit à l'émission une
 * ligne `order_collection` « rien à régler » que les CHECK acceptent, et
 * n'est jamais prélevée ; la facture mixte (un bon payant + un bon à zéro)
 * part au lot pour son total, ou se règle par un virement imputé, sans écart.
 *
 * Le bon à zéro passe par le vrai chemin : une promotion « −100 % au panier »
 * posée par l'écran Promotions, ouverte assez tôt pour couvrir la passation
 * (trois jours avant le service du mois dernier). Aucune date absolue.
 */
import type { CycleStatementView, UnpaidTransferInvoicesView } from "@lfd/contracts";

import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { FIRST_KEY, record, today } from "./bank-transfer-scene.js";
import {
  closesAt,
  COLLECTION,
  clock,
  ctx,
  HOUR_MS,
  invoicedPayer,
  servedBeforeClosure,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { daysAgo, jsonBody } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { posePromotion, promotionTerms } from "./promotion-fixtures.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

useCollectionReturnScene();

const MONTHLY = "/admin/accounting/monthly-invoices";
const CONSISTENCY = "/admin/accounting/bank-transfers/consistency";
/** Bien avant la passation du mois dernier : la promotion la couvre. */
const PROMOTION_DAYS_BACK = 120;

/** « −100 % au panier » pour tout le monde : la commande tombe à zéro. */
async function everythingFree(): Promise<void> {
  await posePromotion(
    staff(),
    promotionTerms({
      internalName: "Tout offert au panier",
      label: { fr: "Remise totale", en: null, it: null },
      effect: { kind: "percent_off", value: 10_000 },
      validFrom: daysAgo(PROMOTION_DAYS_BACK),
      fulfillment: { kind: "basket", pickup: "all", delivery: "all" },
    }),
  );
  ctx.app.get(PricingMaterialsCache).invalidate();
}

async function ordersOf(payerId: string) {
  return ctx.prisma.order.findMany({
    where: { companyId: payerId },
    orderBy: { totalCents: "asc" },
    select: { id: true, totalCents: true, intendedSettlement: true, paymentStatus: true },
  });
}

async function issueMonthly(entityId: string): Promise<void> {
  await staff()
    .post(MONTHLY)
    .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
    .expect(200);
}

async function constitute(entityId: string, expected: 201 | 409): Promise<void> {
  clock.set(new Date(closesAt.getTime() + 2 * HOUR_MS));
  await staff()
    .post(`${COLLECTION}/batches`)
    .set(INTENT_KEY, freshIntent())
    .send({ legalEntityId: entityId })
    .expect(expected);
  await ctx.drain();
}

/** Une facture mixte : un bon payant passé d'abord, puis un bon à zéro. */
async function mixedPayer(entityId: string, ownerSub: string): Promise<string> {
  const payer = await invoicedPayer(ctx, staff, entityId, closesAt, { ownerSub });
  await everythingFree();
  await servedBeforeClosure(ctx, ownerSub, payer, closesAt);
  return payer;
}

describe("la commande au compte à zéro", () => {
  it("🔴 facturée, « rien à régler », jamais prélevée", async () => {
    const entityId = await setUpEntity(staff);
    await everythingFree();
    const payer = await invoicedPayer(ctx, staff, entityId, closesAt);
    const [zero] = await ordersOf(payer);
    expect(zero).toMatchObject({
      totalCents: 0,
      intendedSettlement: "account",
      paymentStatus: "not_required",
    });
    if (zero === undefined) {
      throw new Error("e2e : la commande à zéro n'a pas été passée");
    }

    await issueMonthly(entityId);

    const invoice = await ctx.prisma.invoice.findFirstOrThrow({ where: { payerCompanyId: payer } });
    expect(invoice).toMatchObject({ type: "380", totalTtcCents: 0, nothingDue: true });
    expect(await ctx.prisma.invoiceOrder.count({ where: { orderId: zero.id } })).toBe(1);
    expect(
      await ctx.prisma.orderCollection.findUniqueOrThrow({ where: { orderId: zero.id } }),
    ).toMatchObject({ state: "nothing_due", amountCents: 0, batchId: null });

    // Rien à prélever : la constitution n'a aucune commande.
    await constitute(entityId, 409);
    expect(await ctx.prisma.collectionBatchLine.count()).toBe(0);

    // Le geste « régler autrement » le refuse en nommant le cas, sans rien écrire.
    const refused = await staff()
      .post(`${COLLECTION}/orders/${zero.id}/settle-otherwise`)
      .send({ note: "chèque" })
      .expect(409);
    expect(JSON.stringify(refused.body)).toContain("rien à régler");
    expect(
      await ctx.prisma.orderCollection.findUniqueOrThrow({ where: { orderId: zero.id } }),
    ).toMatchObject({ state: "nothing_due" });

    // Le relevé du cycle le dit « rien à régler », jamais « à prélever ».
    const statement = jsonBody<CycleStatementView>(
      await staff()
        .get(
          `/admin/accounting/statements/companies/${payer}?periodClosesAt=${closesAt.toISOString()}`,
        )
        .expect(200),
    );
    expect(JSON.stringify(statement)).toContain('"collectionState":"nothing_due"');
    expect(JSON.stringify(statement)).not.toContain('"collectionState":"due"');
  });

  it("🔴 la facture mixte (payant + zéro) part au lot pour son total", async () => {
    const entityId = await setUpEntity(staff);
    const payer = await mixedPayer(entityId, "mix-owner");
    const [zero, paid] = await ordersOf(payer);
    expect(zero?.totalCents).toBe(0);
    expect(paid?.totalCents).toBeGreaterThan(0);

    await issueMonthly(entityId);
    const invoice = await ctx.prisma.invoice.findFirstOrThrow({ where: { payerCompanyId: payer } });
    expect(invoice.nothingDue).toBe(false);
    expect(invoice.totalTtcCents).toBeGreaterThan(0);
    expect(await ctx.prisma.invoiceOrder.count({ where: { invoiceId: invoice.id } })).toBe(2);

    await constitute(entityId, 201);

    const line = await ctx.prisma.collectionBatchLine.findFirstOrThrow();
    expect(line.amountCents).toBe(invoice.totalTtcCents);
    expect(
      await ctx.prisma.orderCollection.findUniqueOrThrow({ where: { orderId: zero?.id ?? "" } }),
    ).toMatchObject({ state: "nothing_due", amountCents: 0 });
    expect(
      await ctx.prisma.orderCollection.findUniqueOrThrow({ where: { orderId: paid?.id ?? "" } }),
    ).toMatchObject({ state: "batched" });
  });

  it("🔴 la facture mixte d'un payeur passé au virement : relancée, imputée, sans écart", async () => {
    const entityId = await setUpEntity(staff);
    const payer = await mixedPayer(entityId, "mix-transfer");
    await issueMonthly(entityId);
    const invoice = await ctx.prisma.invoice.findFirstOrThrow({ where: { payerCompanyId: payer } });
    // Sans mandat, passé au virement après l'émission : la facture se suit au virement.
    await ctx.prisma.paymentMandate.updateMany({
      where: { companyId: payer },
      data: { status: "revoked" },
    });
    await ctx.prisma.payerCollectionMeans.create({
      data: {
        id: `means_${payer}`,
        legalEntityId: entityId,
        payerCompanyId: payer,
        effectiveFrom: new Date(closesAt.getTime() + 40 * 24 * HOUR_MS),
        means: "bank_transfer",
        reason: "Le client règle par virement",
        createdAt: closesAt,
        createdByStaffId: "staff-e2e",
      },
    });
    const unpaid = async (): Promise<readonly string[]> =>
      jsonBody<UnpaidTransferInvoicesView>(
        await staff()
          .get(`/admin/accounting/transfer-invoices/unpaid?payerCompanyId=${payer}`)
          .expect(200),
      ).invoices.map((entry) => entry.invoiceId);
    expect(await unpaid()).toEqual([invoice.id]);

    await record(
      entityId,
      {
        receivedOn: today(),
        reference: "VIR-MIXTE",
        invoiceIds: [invoice.id],
        amountCents: invoice.totalTtcCents,
      },
      FIRST_KEY,
    ).expect(201);

    expect(await unpaid()).toEqual([]);
    const states = await ctx.prisma.orderCollection.findMany({
      where: { orderId: { in: (await ordersOf(payer)).map((order) => order.id) } },
      select: { state: true },
      orderBy: { amountCents: "asc" },
    });
    expect(states.map((row) => row.state)).toEqual(["nothing_due", "settled_by_transfer"]);
    const report = jsonBody<{ readonly gaps: number }>(
      await ctx
        .http()
        .post(CONSISTENCY)
        .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
        .expect(200),
    );
    expect(report.gaps).toBe(0);
  });
});

describe("la ligne « rien à régler », face aux contraintes", () => {
  /** Une facture émise d'un bon à zéro : sa ligne `nothing_due`, et le bon. */
  async function nothingDueLine(): Promise<string> {
    const entityId = await setUpEntity(staff);
    await everythingFree();
    const payer = await invoicedPayer(ctx, staff, entityId, closesAt);
    await issueMonthly(entityId);
    const [zero] = await ordersOf(payer);
    return zero?.id ?? "";
  }

  it("le montant : 0 pour « rien à régler », jamais 0 ailleurs", async () => {
    const orderId = await nothingDueLine();

    await expect(
      ctx.prisma
        .$executeRaw`UPDATE "public"."order_collection" SET "amount_cents" = 5 WHERE "order_id" = ${orderId}`,
    ).rejects.toThrow(/order_collection_amount/);
    await expect(
      ctx.prisma
        .$executeRaw`UPDATE "public"."order_collection" SET "state" = 'due' WHERE "order_id" = ${orderId}`,
    ).rejects.toThrow(/order_collection_amount/);
  });

  it("ni lot, ni raison d'exclusion, ni note de règlement", async () => {
    const orderId = await nothingDueLine();

    await expect(
      ctx.prisma
        .$executeRaw`UPDATE "public"."order_collection" SET "batch_id" = 'lot_x', "line_rank" = 1 WHERE "order_id" = ${orderId}`,
    ).rejects.toThrow(/order_collection_in_a_line_or_returned|collection_batch_line/);
    await expect(
      ctx.prisma
        .$executeRaw`UPDATE "public"."order_collection" SET "exclusion_reason" = 'no_mandate' WHERE "order_id" = ${orderId}`,
    ).rejects.toThrow(/order_collection_excluded_has_reason/);
    await expect(
      ctx.prisma
        .$executeRaw`UPDATE "public"."order_collection" SET "settled_note" = 'chèque', "settled_by_staff_id" = 'staff' WHERE "order_id" = ${orderId}`,
    ).rejects.toThrow(/order_collection_settled_is_signed/);
  });

  it("le bon facturé à zéro garde ses montants facturables (`orders_billable_frozen`)", async () => {
    const orderId = await nothingDueLine();

    await expect(
      ctx.prisma
        .$executeRaw`UPDATE "public"."orders" SET "billable_total_cents" = 1000 WHERE "id" = ${orderId}`,
    ).rejects.toThrow(/sont engagés/);
  });

  it("le règlement voulu est figé à la passation", async () => {
    const orderId = await nothingDueLine();

    await expect(
      ctx.prisma
        .$executeRaw`UPDATE "public"."orders" SET "intended_settlement" = 'card' WHERE "id" = ${orderId}`,
    ).rejects.toThrow(/figé à la passation/);
  });
});
