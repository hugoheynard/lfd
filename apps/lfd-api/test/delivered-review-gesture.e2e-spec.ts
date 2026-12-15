/**
 * E2E du **geste commercial dans « Revoir le bon remis »**
 * (`documentation/comptabilite/facturation/plan-geste-commercial.md`).
 *
 * Ce que seul le vrai serveur prouve, par la vraie validation à deux, la
 * vraie chaîne du prix et la vraie lecture de la facture du mois :
 * - le bon d'origine perd les N articles, un complément « geste » les porte
 *   au prix de la commande réduit, la ligne fige son geste, le fait part ;
 * - geste, remplacement et article en plus dans une même revue ;
 * - la limite de prix refuse un geste trop fort, en disant le maximum ;
 * - « offert » sans limite : un complément à zéro, au compte ;
 * - le droit « Geste commercial » est exigé ;
 * - le geste d'un client ne touche pas la facture d'un autre ;
 * - les papiers : une ligne à geste garde sa promotion sur la facture, puis
 *   dit le geste, et le bon du complément le dit en tête et sous la ligne.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import type { DeliveredReviewPreviewView } from "@lfd/contracts";

import {
  approve,
  BASE,
  CROISSANT,
  noteOf,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import {
  invoiceLinesOf,
  invoiceOf,
  proposeReview,
  reviewPreviewOf,
  supplementNoteText,
} from "./delivered-review-scene.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, type E2eContext } from "./e2e-harness.js";
import { posePromotion, promotionTerms } from "./promotion-fixtures.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { BAGUETTE_ARTISANE, PAIN_AU_CHOCOLAT } from "./substitution-scene.js";

/** Le croissant du semis vaut 2,00 € HT : la chaîne d'une commande pro sans règle. */
const CHAIN_MILLICENTS = 200_000;

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

/** L'équipe de la revue, et un auteur qui tient en plus le droit du geste. */
async function gestureTeam() {
  const members = await team(ctx);
  await ctx
    .asSub(E2E_STAFF_SUB)
    .post("/admin/staff-roles")
    .send({
      key: "geste-commercial",
      label: "Geste commercial",
      grants: [
        { resource: "b2b_accounting_adjustments", action: "write" },
        { resource: "b2b_accounting_adjustments_gesture", action: "write" },
      ],
    })
    .expect(201);
  const giver = await staffWithRole(ctx, "auteur-du-geste", "geste-commercial");
  return { ...members, giver };
}

function gesture(quantity: number, mode: string, value: number | null = null) {
  return { sku: CROISSANT, quantity, mode, value, reasonCode: "damaged_goods" };
}

async function linksOf(originId: string) {
  return ctx.prisma.orderSupplement.findMany({
    where: { originOrderId: originId },
    select: { orderId: true, kind: true },
    orderBy: { kind: "asc" },
  });
}

/** La revue proposée par qui tient le geste, validée par une autre personne. */
async function reviewed(
  members: Awaited<ReturnType<typeof gestureTeam>>,
  orderId: string,
  review: object,
): Promise<void> {
  const proposalId = await proposeReview(members.giver.agent, orderId, review);
  await approve(ctx, members.approver.agent, proposalId);
}

function baseOf(invoice: Awaited<ReturnType<typeof invoiceOf>>): number {
  return invoice.categories.reduce((sum, category) => sum + category.taxableBaseCents, 0);
}

describe("le geste commercial sur une ligne remise", () => {
  it("🔴 geste seul : 6 croissants sur 10 à −50 % — le bon passe à 4, le complément les porte à 1,00 €", async () => {
    const members = await gestureTeam();
    const origin = await remittedAccountOrder(ctx, 10);
    const before = await invoiceOf(ctx, origin.id, [origin.id]);

    await reviewed(members, origin.id, { gestures: [gesture(6, "percent", 5_000)] });

    const links = await linksOf(origin.id);
    expect(links.map((link) => link.kind)).toEqual(["gesture"]);
    const gestureId = links[0]?.orderId ?? "";
    const [line] = await ctx.prisma.orderLine.findMany({ where: { orderId: gestureId } });
    expect(line).toMatchObject({ sku: CROISSANT, quantity: 6, unitPriceMillicents: 100_000 });
    expect(line?.pricingGesture).toEqual({
      mode: "percent",
      value: 5_000,
      chainUnitMillicents: CHAIN_MILLICENTS,
      reasonCode: "damaged_goods",
    });
    const note = await noteOf(ctx, origin.id);
    expect(note.lines.map(({ sku, quantity }) => ({ sku, quantity }))).toEqual([
      { sku: CROISSANT, quantity: 4 },
    ]);
    expect(
      await ctx.prisma.activityEvent.count({
        where: { type: "order.gesture_recorded", subjectId: origin.id },
      }),
    ).toBe(1);
    // La facture du mois : 6 articles quittent le bon à 2,00 € et reviennent à 1,00 €.
    const after = await invoiceOf(ctx, origin.id, [origin.id, gestureId]);
    expect(baseOf(after) - baseOf(before)).toBe(-600);
  });

  it("🔴 geste, remplacement et article en plus dans une même revue", async () => {
    const members = await gestureTeam();
    const origin = await remittedAccountOrder(ctx, 10);

    await reviewed(members, origin.id, {
      replacements: [
        {
          replacedSku: CROISSANT,
          replacedQuantity: 2,
          replacementSku: PAIN_AU_CHOCOLAT,
          replacementQuantity: 2,
        },
      ],
      corrections: [{ sku: CROISSANT, delivered: 8 }],
      extras: [{ sku: BAGUETTE_ARTISANE, quantity: 1 }],
      gestures: [gesture(3, "offered")],
      replacementPricing: "replacement",
    });

    expect((await linksOf(origin.id)).map((link) => link.kind)).toEqual([
      "gesture",
      "substitution",
    ]);
    const note = await noteOf(ctx, origin.id);
    expect(note.lines.map(({ quantity }) => quantity)).toEqual([5]);
  });

  it("🔴 la limite de prix refuse un geste trop fort, et dit le maximum", async () => {
    const members = await gestureTeam();
    await ctx
      .asSub(E2E_STAFF_SUB)
      .put("/admin/pricing/floors")
      .set(INTENT_KEY, freshIntent())
      .send({ scope: { type: "global", id: null }, mode: "percent", value: 6_000 })
      .expect(204);
    // Le complément se chiffre à la passation de l'origine : la limite y était déjà.
    await ctx.prisma.priceFloor.updateMany({ data: { validFrom: new Date(daysAgo(30)) } });
    ctx.app.get(PricingMaterialsCache).invalidate();
    const origin = await remittedAccountOrder(ctx, 10);

    const preview: DeliveredReviewPreviewView = await reviewPreviewOf(
      members.giver.agent,
      origin.id,
      { gestures: [gesture(6, "percent", 5_000)] },
    );

    expect(preview).toMatchObject({ kind: "refused", code: "pricing.gesture.below_price_limit" });
    expect(preview.kind === "refused" ? preview.message : "").toContain("au plus −40 %");
    // « Offert » non plus : une limite vaut toujours plus que zéro.
    expect(
      await reviewPreviewOf(members.giver.agent, origin.id, { gestures: [gesture(6, "offered")] }),
    ).toMatchObject({ kind: "refused", code: "pricing.gesture.below_price_limit" });
  });

  it("« offert » sans limite : un complément à zéro, au compte", async () => {
    const members = await gestureTeam();
    const origin = await remittedAccountOrder(ctx, 10);

    await reviewed(members, origin.id, { gestures: [gesture(4, "offered")] });

    const [link] = await linksOf(origin.id);
    const offered = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: link?.orderId ?? "" },
      select: { totalCents: true, intendedSettlement: true },
    });
    expect(offered).toEqual({ totalCents: 0, intendedSettlement: "account" });
  });

  it("🔴 sans le droit « Geste commercial », la revue qui en porte un est refusée (403)", async () => {
    const { author } = await gestureTeam();
    const origin = await remittedAccountOrder(ctx, 10);
    const review = { gestures: [gesture(2, "offered")] };
    const preview = await reviewPreviewOf(author.agent, origin.id, review);
    if (preview.kind !== "possible") {
      throw new Error(`Aperçu refusé : ${preview.message}`);
    }

    await author.agent
      .post(`${BASE}/orders/${origin.id}/delivered-review/proposal`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...review, reasonCode: "other", reason: "écrasés", seen: preview.seen })
      .expect(403);
    expect(await linksOf(origin.id)).toEqual([]);
  });

  it("🔴 le geste d'un client reste sur sa facture : celle d'un autre ne bouge pas", async () => {
    const members = await gestureTeam();
    const mine = await remittedAccountOrder(ctx, 10);
    const other = await remittedAccountOrder(ctx, 10);
    const otherBefore = await invoiceOf(ctx, other.id, [other.id]);

    await reviewed(members, mine.id, { gestures: [gesture(5, "offered")] });

    const [link] = await linksOf(mine.id);
    const [placed, origin] = await Promise.all([
      ctx.prisma.order.findUniqueOrThrow({
        where: { id: link?.orderId ?? "" },
        select: { companyId: true },
      }),
      ctx.prisma.order.findUniqueOrThrow({ where: { id: mine.id }, select: { companyId: true } }),
    ]);
    expect(placed.companyId).toBe(origin.companyId);
    expect(await linksOf(other.id)).toEqual([]);
    expect(await invoiceOf(ctx, other.id, [other.id])).toEqual(otherBefore);
  });
});

describe("les papiers d'un geste commercial", () => {
  it("🔴 une ligne à geste garde sa promotion : la facture la dit, puis le geste, et le bon aussi", async () => {
    const members = await gestureTeam();
    await ctx.prisma.$executeRawUnsafe("SELECT public.bascule_des_promotions()");
    // −15 % « dans le prix affiché » : 2,00 € → 1,70 €, puis −50 % → 0,85 €.
    await posePromotion(ctx.asSub(E2E_STAFF_SUB), promotionTerms());
    ctx.app.get(PricingMaterialsCache).invalidate();
    const origin = await remittedAccountOrder(ctx, 10);

    await reviewed(members, origin.id, { gestures: [gesture(6, "percent", 5_000)] });

    const [link] = await linksOf(origin.id);
    const gestureId = link?.orderId ?? "";
    const lines = await invoiceLinesOf(ctx, origin.id, [origin.id, gestureId]);
    const onGesture = lines.find((line) => line.substitution !== undefined);
    expect(onGesture).toMatchObject({
      sku: CROISSANT,
      unitPriceMillicents: 85_000,
      priceDiscount: {
        grossUnitPriceMillicents: CHAIN_MILLICENTS,
        labels: ["Promotion de printemps -15 %", "Geste commercial -50 %"],
      },
      substitution: { phrase: `Geste commercial sur ${origin.orderNumber}` },
    });
    // La ligne d'origine garde sa promotion seule, et ne se fond pas dans le complément.
    expect(lines.find((line) => line.substitution === undefined)?.priceDiscount).toEqual({
      grossUnitPriceMillicents: CHAIN_MILLICENTS,
      labels: ["Promotion de printemps"],
    });

    const text = await supplementNoteText(ctx, gestureId);
    expect(text).toContain(`Geste commercial sur la commande ${origin.orderNumber}`);
    expect(text).toContain("Promotion de printemps -15 % · Geste commercial -50 %");
    expect(text).not.toContain("damaged");
  });
});
