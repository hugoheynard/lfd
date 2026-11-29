/**
 * E2E du **prix d'un complément constaté après coup**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 36, et les arbitrages de Hugo au § 35) :
 * - le tarif changé après la passation de l'origine : le complément est au
 *   prix d'avant, celui de la passation ;
 * - le palier se juge sur la quantité totale livrée (le bon remis de
 *   l'origine plus le complément) ;
 * - la remise habituelle du client (un pourcentage de l'origine) est rejouée ;
 * - une origine en livraison : le complément n'entre pas dans les livraisons
 *   « à répartir » du jour, celles que « Proposer » compose.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import { CompanyStatus, DeferredTerm } from "../src/platform/database/client/client.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { ADMIN_VERIFIER_OVERRIDE, dayView, seedDelivery } from "./delivery-rounds-scene.js";
import { CROISSANT, approve, remittedAccountOrder, team } from "./delivered-correction-scene.js";
import {
  proposeSupplement,
  supplementPreviewOf,
  supplementStateOf,
} from "./delivered-supplement-scene.js";
import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, type E2eContext } from "./e2e-harness.js";
import { handOver, pickupSite } from "./order-factory.js";
import { posePromotion, promotionTerms } from "./promotion-fixtures.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  ctx.app.get(PricingMaterialsCache).invalidate();
});

/** Le prix unitaire du croissant sur une commande. */
async function croissantPriceOf(orderId: string): Promise<number> {
  const { lines } = await supplementStateOf(ctx, orderId);
  const line = lines.find((candidate) => candidate.sku === CROISSANT);
  if (line === undefined) {
    throw new TypeError(`Pas de croissant sur la commande ${orderId}.`);
  }
  return line.unitPriceMillicents;
}

/** L'aperçu d'un complément de `quantity` croissants, qui doit être possible. */
async function possiblePreview(orderId: string, quantity: number) {
  const { author } = await team(ctx);
  const preview = await supplementPreviewOf(author.agent, orderId, [{ sku: CROISSANT, quantity }]);
  if (preview.kind !== "possible") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  return preview;
}

describe("le prix du complément est celui de la passation de l'origine", () => {
  it("🔴 un tarif relevé depuis la passation ne touche pas le complément", async () => {
    const origin = await remittedAccountOrder(ctx, 5);
    const originPrice = await croissantPriceOf(origin.id);
    // Le référentiel relève le tarif APRÈS la passation de l'origine : la
    // trace et l'article s'écrivent ensemble, comme un push.
    const trace = await ctx.prisma.catalogPriceHistory.findFirstOrThrow({
      where: { sku: CROISSANT },
    });
    await ctx.prisma.catalogPriceHistory.create({
      data: {
        ...trace,
        id: "cph_releve",
        priceMillicents: trace.priceMillicents * 2,
        recordedAt: new Date(),
      },
    });
    await ctx.prisma.catalogItem.update({
      where: { sku: CROISSANT },
      data: { priceMillicents: trace.priceMillicents * 2 },
    });
    ctx.app.get(PricingMaterialsCache).invalidate();

    const preview = await possiblePreview(origin.id, 2);

    expect(preview.lines).toEqual([
      expect.objectContaining({ sku: CROISSANT, quantity: 2, unitPriceMillicents: originPrice }),
    ]);
    expect(preview.pricedAsOf).toBe(
      (
        await ctx.prisma.order.findUniqueOrThrow({
          where: { id: origin.id },
          select: { createdAt: true },
        })
      ).createdAt.toISOString(),
    );
  });

  it("🔴 le palier se juge sur la quantité totale livrée, l'origine comprise", async () => {
    await ctx.prisma.volumeLadder.create({
      data: {
        id: "ladder_complement",
        scopeType: "product",
        scopeId: CROISSANT,
        audienceType: "all",
        audienceId: null,
        unit: "percent",
        tiers: [{ minQuantity: 10, value: 1_500 }],
        label: "Barème dix pièces",
        validFrom: new Date(daysAgo(30)),
        createdBy: "e2e",
      },
    });
    ctx.app.get(PricingMaterialsCache).invalidate();
    const origin = await remittedAccountOrder(ctx, 8);
    const originPrice = await croissantPriceOf(origin.id);

    const preview = await possiblePreview(origin.id, 2);

    // Huit plus deux : le palier « dix » mord, comme si les dix avaient été saisis.
    expect(preview.lines[0]?.unitPriceMillicents).toBeLessThan(originPrice);
    expect(preview.lines[0]?.quantity).toBe(2);
  });

  it("🔴 la remise habituelle du client, acquise sur l'origine, est rejouée", async () => {
    await ctx.prisma.$executeRawUnsafe("SELECT public.bascule_des_promotions()");
    const promotionId = await posePromotion(
      ctx.asSub(E2E_STAFF_SUB),
      promotionTerms({
        label: { fr: "Remise habituelle", en: null, it: null },
        effect: { kind: "percent_off", value: 1_000 },
        validFrom: daysAgo(10),
        fulfillment: {
          kind: "basket",
          pickup: { points: [await pickupSite(ctx.prisma)] },
          delivery: "none",
        },
      }),
    );
    ctx.app.get(PricingMaterialsCache).invalidate();
    const origin = await remittedAccountOrder(ctx, 5);
    expect((await supplementStateOf(ctx, origin.id)).discountCents).toBeGreaterThan(0);
    // Archivée depuis : jugée à neuf, elle ne mordrait plus. Rejouée, elle reste acquise.
    await ctx
      .asSub(E2E_STAFF_SUB)
      .post(`/admin/promotions/${promotionId}/archive`)
      .send({ reason: "fin de la remise" })
      .expect(204);
    ctx.app.get(PricingMaterialsCache).invalidate();

    const preview = await possiblePreview(origin.id, 2);

    const subtotal = preview.lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
    expect(preview.discountCents).toBe(Math.round(subtotal / 10));
  });
});

describe("une origine en livraison", () => {
  it("🔴 le complément n'entre pas dans les livraisons à répartir de son jour", async () => {
    const day = daysAgo(1).slice(0, 10);
    const { author, approver } = await team(ctx);
    const seeded = await seedDelivery(ctx, day);
    const origin = { id: seeded.id, orderNumber: seeded.reference, paymentIntentId: null };
    const company = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: origin.id },
      select: { companyId: true, totalCents: true },
    });
    await ctx.prisma.company.update({
      where: { id: company.companyId ?? "" },
      data: { status: CompanyStatus.active, grantedTerms: [DeferredTerm.monthly] },
    });
    await ctx.prisma.orderCollection.create({
      data: {
        orderId: origin.id,
        state: "due",
        amountCents: company.totalCents,
        updatedAt: new Date(),
      },
    });
    await handOver(ctx, origin);
    const { proposalId } = await proposeSupplement(author.agent, origin.id, [
      { sku: CROISSANT, quantity: 2 },
    ]);
    const approval = await approve(ctx, approver.agent, proposalId);

    const unassigned = (await dayView(ctx, day)).unassigned.map((order) => order.orderId);

    expect(unassigned).toContain(origin.id);
    expect(unassigned).not.toContain(approval.result["supplementOrderId"]);
  });
});
