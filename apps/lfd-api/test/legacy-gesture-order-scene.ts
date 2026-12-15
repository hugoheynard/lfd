/**
 * La scène d'un **geste commercial d'avant** : des articles sortis du bon de
 * leur commande et portés, réduits, par un complément
 * (`documentation/comptabilite/facturation/plan-geste-sur-le-bon.md`, § 4) —
 * ORD-788 sur ORD-548.
 *
 * ⚠️ Plus aucun chemin n'écrit cette forme. La scène la refait au plus près du
 * vrai : le livré corrigé par la route de la revue, puis un complément composé,
 * placé et remis par le port des commandes, au prix de la ligne réduit et avec
 * la trace du geste. Deux colonnes seulement s'écrivent par Prisma, parce que
 * le domaine ne sait plus les dire : la sorte du lien, et les montants nuls d'un
 * complément offert.
 */
import { roundToCents, scaleByBasisPoints, fromCents } from "@lfd/money";

import { DeliveredSupplementPlacing } from "../src/lafoliecoffee/orders/supplement/domain/ports/delivered-supplement-placing.js";
import { supplementOutcomeOf } from "../src/lafoliecoffee/orders/supplement/domain/services/supplement-outcome.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { IntendedSettlement } from "../src/platform/database/client/client.js";
import { approve, CROISSANT, type Member } from "./delivered-correction-scene.js";
import { proposeReview } from "./delivered-review-scene.js";
import { E2E_STAFF_ID, type E2eContext } from "./e2e-harness.js";

const HALF_BP = 5_000;

/** Le geste d'hier : à moitié prix, ou offert. */
export interface LegacyGestureSeed {
  readonly quantity: number;
  readonly offered?: boolean;
  /** Absent : le croissant. */
  readonly sku?: string;
}

export interface LegacyGestureOrder {
  readonly id: string;
  readonly number: string;
}

/** Les articles quittent le bon de l'origine, un complément « geste » les porte. */
export async function legacyGestureOrder(
  ctx: E2eContext,
  originId: string,
  members: { readonly author: Member; readonly approver: Member },
  { quantity, offered = false, sku = CROISSANT }: LegacyGestureSeed,
): Promise<LegacyGestureOrder> {
  const onNote = await ctx.prisma.deliveryNoteLine.aggregate({
    where: { sku, note: { orderId: originId } },
    _sum: { quantity: true },
  });
  const proposalId = await proposeReview(members.author.agent, originId, {
    corrections: [{ sku, delivered: (onNote._sum.quantity ?? 0) - quantity }],
  });
  await approve(ctx, members.approver.agent, proposalId);
  const correction = await ctx.prisma.deliveryNoteCorrection.findFirstOrThrow({
    where: { orderId: originId, replacedAt: null },
  });
  const placed = await placeHalfPrice(ctx, originId, proposalId, sku, quantity);
  await ctx.prisma.$transaction([
    // Le lien est écrit une fois (`order_supplement_written_once`) : la scène
    // refait une ligne que le domaine ne sait plus naître, jamais une retouche.
    ctx.prisma.$executeRaw`SET LOCAL session_replication_role = replica`,
    ctx.prisma.orderSupplement.update({
      where: { orderId: placed.id },
      // Écrit dans la même unité que sa correction : le même instant.
      data: { kind: "gesture", recordedAt: correction.recordedAt },
    }),
  ]);
  if (offered) {
    await zeroOut(ctx, placed.id);
  }
  await ctx.drain();
  return placed;
}

async function placeHalfPrice(
  ctx: E2eContext,
  originId: string,
  proposalId: string,
  sku: string,
  quantity: number,
): Promise<LegacyGestureOrder> {
  const placing = ctx.app.get(DeliveredSupplementPlacing, { strict: false });
  const ordered = await ctx.prisma.orderLine.findFirstOrThrow({
    where: { orderId: originId, sku },
  });
  const quote = await placing.quote(
    originId,
    [{ sku, quantity, saleUnit: ordered.saleUnit === "weight" ? "weight" : "piece" }],
    E2E_STAFF_ID,
  );
  const lines = quote.pricing.context.lines.map((line) => {
    // Au prix de la commande : le semis du catalogue n'a pas celui du test à sa passation.
    const chain = ordered.unitPriceMillicents;
    return {
      ...line,
      unitPriceMillicents: roundToCents(scaleByBasisPoints(fromCents(chain), HALF_BP, -1)),
      pricing:
        line.pricing == null
          ? null
          : {
              ...line.pricing,
              basePriceMillicents: chain,
              steps: [],
              gesture: {
                mode: "percent" as const,
                value: HALF_BP,
                chainUnitMillicents: chain,
                reasonCode: "damaged_goods",
              },
            },
    };
  });
  const reduced = {
    ...quote,
    pricing: { ...quote.pricing, context: { ...quote.pricing.context, lines } },
  };
  const placed = await ctx.app.get(UnitOfWork, { strict: false }).run(async () => {
    const prepared = await placing.prepareLocked(reduced);
    return placing.placeLocked(prepared, supplementOutcomeOf(prepared.origin, prepared.draft), {
      staffUserId: E2E_STAFF_ID,
      proposalId,
      reasonCode: "other",
      reason: "Autre — geste commercial",
    });
  });
  return { id: placed.supplementOrderId, number: placed.supplementOrderNumber };
}

/** Le complément d'un geste « offert » : tout à zéro, au compte, comme il s'écrivait. */
async function zeroOut(ctx: E2eContext, orderId: string): Promise<void> {
  const [line] = await ctx.prisma.orderLine.findMany({ where: { orderId } });
  const chain = line?.pricingGesture;
  if (line === undefined || chain === null || typeof chain !== "object" || Array.isArray(chain)) {
    throw new Error("Le complément semé ne porte pas son geste.");
  }
  await ctx.prisma.orderLine.update({
    where: { id: line.id },
    data: {
      unitPriceMillicents: 0,
      lineTotalCents: 0,
      pricingGesture: {
        mode: "offered",
        chainUnitMillicents: chain?.["chainUnitMillicents"] ?? 0,
        reasonCode: "damaged_goods",
      },
    },
  });
  await ctx.prisma.deliveryNoteLine.updateMany({
    where: { note: { orderId } },
    data: { unitPriceMillicents: 0, lineTotalCents: 0 },
  });
  await ctx.prisma.deliveryNote.updateMany({
    where: { orderId },
    data: { subtotalCents: 0, vatCents: 0, totalCents: 0, vatShares: [] },
  });
  await ctx.prisma.order.update({
    where: { id: orderId },
    data: {
      subtotalCents: 0,
      vatCents: 0,
      totalCents: 0,
      vatShares: [],
      intendedSettlement: IntendedSettlement.account,
      billableSubtotalCents: 0,
      billableVatCents: 0,
      billableVatShares: [],
      billableTotalCents: 0,
    },
  });
  await ctx.prisma.orderCollection.deleteMany({ where: { orderId } });
}
