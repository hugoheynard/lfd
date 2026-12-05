/**
 * E2E — **une commande au compte à zéro se pointe, se corrige et se clôt**
 * comme une commande au compte (plan
 * `documentation/comptabilite/facturation/plan-commandes-a-zero-et-offertes.md`,
 * § 2.5, lot Z2).
 *
 * Ce que seul le vrai serveur prouve :
 * - une commande ramenée à zéro par une remise de panier (−100 %) et voulue au
 *   compte est pointée par la route de la clôture, son livré se corrige par la
 *   validation à deux, et la facture du mois la prend à zéro, « rien à
 *   régler », sans aucun prélèvement ;
 * - un bon à montant positif dont la correction rend le facturable nul (une
 *   remise d'un montant fixe qui couvre ce qui est parti) : sa ligne
 *   d'encaissement ouverte passe « rien à régler », et la facture le dit.
 *
 * Le retrait passe par la commande du commerce, à l'instant de service (avant
 * la clôture) : le bon remis et le jour de réception sont ceux du vrai geste.
 * Aucune date absolue : la clôture est celle du mois précédent.
 */
import { CommandBus } from "@nestjs/cqrs";

import { MarkOrderFulfilledCommand } from "../src/lafoliecoffee/orders/application/commands/mark-order-fulfilled.command.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import {
  closesAt,
  COLLECTION,
  clock,
  ctx,
  DAY_MS,
  HOUR_MS,
  invoicedPayer,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import {
  approve,
  CROISSANT,
  moneyOf,
  noteOf,
  propose,
  team,
} from "./delivered-correction-scene.js";
import { daysAgo, E2E_STAFF_ID } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { posePromotion, promotionTerms } from "./promotion-fixtures.js";
import { placeServedOrder, type ServedOrder } from "./served-order.js";

useCollectionReturnScene();

const MONTHLY = "/admin/accounting/monthly-invoices";
const CLOSURES = "/admin/accounting/adjustments/closures";
/** Bien avant la passation du mois dernier : la promotion la couvre. */
const PROMOTION_DAYS_BACK = 120;
/** Le service, trois jours avant la clôture ; le retrait, deux heures après. */
const SERVED_DAYS_BEFORE = 3;

let sequence = 0;

async function basketPromotion(
  name: string,
  effect: { readonly kind: "percent_off" | "basket_amount_off"; readonly value: number },
): Promise<void> {
  await posePromotion(
    staff(),
    promotionTerms({
      internalName: name,
      label: { fr: name, en: null, it: null },
      effect,
      validFrom: daysAgo(PROMOTION_DAYS_BACK),
      fulfillment: { kind: "basket", pickup: "all", delivery: "all" },
    }),
  );
  ctx.app.get(PricingMaterialsCache).invalidate();
}

/**
 * Un payeur au mensuel, avec son mandat, par la scène des prélèvements — qui
 * lui passe déjà un premier bon, remis sans bon de livraison.
 */
async function payer(
  entityId: string,
): Promise<{ readonly companyId: string; readonly ownerId: string }> {
  sequence += 1;
  const ownerSub = `z2-owner-${String(sequence)}`;
  const companyId = await invoicedPayer(ctx, staff, entityId, closesAt, { ownerSub });
  const owner = await ctx.prisma.user.findFirstOrThrow({
    where: { email: `${ownerSub}@port.test` },
  });
  return { companyId, ownerId: owner.id };
}

/** Passée au compte, puis remise par la commande du commerce à l'instant de service. */
async function servedAndHandedOver(
  companyId: string,
  ownerId: string,
  quantity: number,
): Promise<ServedOrder> {
  const servedAt = new Date(closesAt.getTime() - SERVED_DAYS_BEFORE * DAY_MS);
  const order = await placeServedOrder(ctx, {
    buyerUserId: ownerId,
    companyId,
    servedAt,
    lines: [{ sku: CROISSANT, quantity }],
  });
  await ctx.app
    .get(CommandBus)
    .execute(
      new MarkOrderFulfilledCommand(
        order.orderNumber,
        E2E_STAFF_ID,
        new Date(servedAt.getTime() + 2 * HOUR_MS),
        "scan",
      ),
    );
  await ctx.drain();
  return order;
}

function point(companyId: string, orderIds: readonly string[]) {
  return staff()
    .post(`${CLOSURES}/${closesAt.toISOString()}/companies/${companyId}/pointage`)
    .set(INTENT_KEY, freshIntent())
    .send({ orderIds, note: "vu au comptoir" })
    .expect(204);
}

function livePointages(orderId: string): Promise<number> {
  return ctx.prisma.orderPointage.count({ where: { orderId, retractedAt: null } });
}

async function issueMonthly(entityId: string): Promise<void> {
  await staff()
    .post(MONTHLY)
    .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
    .expect(200);
}

async function constitutionRefused(entityId: string): Promise<void> {
  clock.set(new Date(closesAt.getTime() + 2 * HOUR_MS));
  await staff()
    .post(`${COLLECTION}/batches`)
    .set(INTENT_KEY, freshIntent())
    .send({ legalEntityId: entityId })
    .expect(409);
  await ctx.drain();
  expect(await ctx.prisma.collectionBatchLine.count()).toBe(0);
}

describe("la commande au compte à zéro, pointée et corrigée", () => {
  it("🔴 pointée, son livré corrigé, close : facturée à zéro, jamais prélevée", async () => {
    const entityId = await setUpEntity(staff);
    await basketPromotion("Tout offert au panier", { kind: "percent_off", value: 10_000 });
    const { companyId, ownerId } = await payer(entityId);
    const order = await servedAndHandedOver(companyId, ownerId, 5);
    expect(order.totalCents).toBe(0);
    expect(await moneyOf(ctx, order.id)).toEqual({ billable: 0, collection: null });

    await point(companyId, [order.id]);
    expect(await livePointages(order.id)).toBe(1);

    const { author, approver } = await team(ctx);
    const { proposalId, seen } = await propose(author.agent, order.id, 3);
    expect(seen).toEqual({ billableBeforeCents: 0, billableAfterCents: 0 });
    await approve(ctx, approver.agent, proposalId);
    expect((await noteOf(ctx, order.id)).contentVersion).toBe(2);
    expect(await moneyOf(ctx, order.id)).toEqual({ billable: 0, collection: null });

    // La correction fait tomber le pointage ; on pointe le bon corrigé.
    expect(await livePointages(order.id)).toBe(0);
    await point(companyId, [order.id]);

    await issueMonthly(entityId);
    const invoice = await ctx.prisma.invoice.findFirstOrThrow({
      where: { payerCompanyId: companyId },
    });
    expect(invoice).toMatchObject({ type: "380", totalTtcCents: 0, nothingDue: true });
    expect(
      await ctx.prisma.orderCollection.findUniqueOrThrow({ where: { orderId: order.id } }),
    ).toMatchObject({ state: "nothing_due", amountCents: 0, batchId: null });
    await constitutionRefused(entityId);
  });

  it("🔴 un bon positif dont la correction rend le facturable nul : « rien à régler »", async () => {
    const entityId = await setUpEntity(staff);
    // Le prix d'un croissant, lu sur un bon témoin passé sans remise.
    const { companyId, ownerId } = await payer(entityId);
    const unit = (await servedAndHandedOver(companyId, ownerId, 1)).totalCents;
    await basketPromotion("Trois croissants offerts", {
      kind: "basket_amount_off",
      value: 3 * unit,
    });
    const order = await servedAndHandedOver(companyId, ownerId, 5);
    expect(order.totalCents).toBeGreaterThan(0);
    // Une ligne d'encaissement ouverte, comme en pose la scène du livré corrigé.
    await ctx.prisma.orderCollection.create({
      data: {
        orderId: order.id,
        state: "due",
        amountCents: order.totalCents,
        updatedAt: new Date(),
      },
    });

    const { author, approver } = await team(ctx);
    const { proposalId, seen } = await propose(author.agent, order.id, 2);
    expect(seen.billableBeforeCents).toBe(order.totalCents);
    expect(seen.billableAfterCents).toBe(0);
    await approve(ctx, approver.agent, proposalId);
    expect(await moneyOf(ctx, order.id)).toEqual({ billable: 0, collection: 0 });
    expect(
      await ctx.prisma.orderCollection.findUniqueOrThrow({ where: { orderId: order.id } }),
    ).toMatchObject({ state: "nothing_due", exclusionReason: null });

    // La facture prend le bon à zéro à côté des deux bons payants du payeur.
    await issueMonthly(entityId);
    expect(await ctx.prisma.invoiceOrder.count({ where: { orderId: order.id } })).toBe(1);
    expect(
      await ctx.prisma.orderCollection.findUniqueOrThrow({ where: { orderId: order.id } }),
    ).toMatchObject({ state: "nothing_due", amountCents: 0, batchId: null });
  });
});
