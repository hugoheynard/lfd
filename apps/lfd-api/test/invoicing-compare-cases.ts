/**
 * **Les fabriques des cas de la comparaison des factures** que les autres
 * scènes n'ont pas sous cette forme : livraison offerte au franco, remises,
 * remplacement d'article, payeur public, carte acquittée et son avoir
 * (`test/invoicing-compare.e2e-spec.ts`, plan
 * `documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 9.1).
 *
 * Toutes passent par les routes et les commandes de la production ; l'instant
 * est celui de l'horloge fixe de la scène, jamais celui du mur.
 */
import { CommandBus } from "@nestjs/cqrs";

import { MarkOrderFulfilledCommand } from "../src/lafoliecoffee/orders/application/commands/mark-order-fulfilled.command.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { cardPaid, recordCardEvent } from "./card-payments.js";
import { approve, team } from "./delivered-correction-scene.js";
import { E2E_STAFF_ID, jsonBody } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import {
  beforeClosure,
  clock,
  ctx,
  DAY_MS,
  month,
  settle,
  staff,
} from "./invoicing-compare-scene.js";
import {
  pickupSite,
  placeOrder,
  type FulfillmentSeed,
  type OrderLineSeed,
  type OrderSeed,
  type PlacedTestOrder,
} from "./order-factory.js";
import { onlyVariant, posePromotion, promotionTerms } from "./promotion-fixtures.js";
import { placeServedOrder } from "./served-order.js";
import { proposeSubstitution } from "./substitution-scene.js";

export const CROISSANT = "VIE-001-1";
export const PAIN_AU_CHOCOLAT = "VIE-002-1";
export const BAGUETTE = "PAI-002-1";

const COURIER_ADDRESS = {
  label: "Hôtel",
  ligne1: "12 rue du Test",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

/**
 * La livraison offerte par le franco de la route, sans libellé de promotion :
 * une zone, le barème et le seuil des pros, l'adresse du client à une heure
 * inscrite. Rend l'acheminement et la tranche à passer.
 */
export async function francoDelivery(customer: {
  readonly companyId: string;
  readonly ownerSub: string;
}): Promise<{ readonly fulfillment: FulfillmentSeed; readonly window: OrderSeed["window"] }> {
  await staff()
    .post("/admin/delivery-zones")
    .set(INTENT_KEY, freshIntent())
    .send({
      label: "Val d'Isère",
      postalPrefixes: ["73150"],
      fee: { mode: "amount", cents: 2_000 },
    })
    .expect(201);
  await staff()
    .patch("/admin/delivery-pricing")
    .send({ b2b: { fee: { mode: "amount", cents: 900 }, freeDeliveryThresholdCents: 1_000 } })
    .expect(204);
  const created = await ctx
    .asSub(customer.ownerSub)
    .post(`/companies/${customer.companyId}/delivery-addresses`)
    .set(INTENT_KEY, freshIntent())
    .send({
      ...COURIER_ADDRESS,
      isDefault: true,
      specs: {
        signatureRequired: null,
        note: "",
        slotList: { mode: "everyday", slots: [] },
        deliveryContact: null,
        gps: null,
        windowMode: "deadline",
        deadlines: { mode: "everyday", times: ["10:00"] },
      },
    })
    .expect(201);
  return {
    fulfillment: {
      method: "delivery",
      address: { ...COURIER_ADDRESS, label: "" },
      addressId: jsonBody<{ id: string }>(created).id,
    },
    window: { start: null, end: "10:00" },
  };
}

/**
 * Une remise dans le prix affiché du croissant (−12 %) et une remise de
 * panier (−10 %) qui se ventile sur les deux taux, ouvertes depuis le début
 * du mois facturé.
 */
export async function priceAndBasketDiscounts(): Promise<void> {
  const validFrom = month.cycle().startsAt.toISOString();
  await posePromotion(
    staff(),
    promotionTerms({
      internalName: "Moins douze sur le croissant",
      label: { fr: "Croissants du printemps", en: null, it: null },
      effect: { kind: "percent_off", value: 1_200 },
      cumulative: true,
      validFrom,
      fulfillment: { kind: "displayed_price" },
      scope: onlyVariant(CROISSANT),
    }),
  );
  await posePromotion(
    staff(),
    promotionTerms({
      internalName: "Moins dix au panier",
      label: { fr: "Moins dix pour cent", en: null, it: null },
      effect: { kind: "percent_off", value: 1_000 },
      cumulative: true,
      validFrom,
      fulfillment: { kind: "basket", pickup: "all", delivery: "all" },
    }),
  );
  ctx.app.get(PricingMaterialsCache).invalidate();
}

/**
 * Un bon au compte servi `daysBefore` jours avant la clôture et retiré au
 * comptoir ce jour-là, par la commande du retrait : un rattrapage n'ouvre que
 * sur un bon remis par ce geste.
 */
export async function bonHandedOverAtCounter(
  customer: { readonly companyId: string; readonly ownerId: string },
  daysBefore: number,
  lines: readonly OrderLineSeed[],
): Promise<PlacedTestOrder> {
  const servedAt = beforeClosure(daysBefore);
  const order = await placeServedOrder(ctx, {
    buyerUserId: customer.ownerId,
    companyId: customer.companyId,
    servedAt,
    lines,
  });
  const now = clock.now();
  clock.set(servedAt);
  try {
    await ctx.app
      .get(CommandBus)
      .execute(new MarkOrderFulfilledCommand(order.orderNumber, E2E_STAFF_ID, servedAt, "scan"));
    await settle();
  } finally {
    clock.set(now);
  }
  return order;
}

/**
 * 2 croissants sur 5 remplacés par 2 pains au chocolat, au prix commandé, par
 * la validation à deux — le lendemain du service, à l'horloge de la scène.
 */
export async function substituteTwoCroissants(origin: PlacedTestOrder, at: Date): Promise<void> {
  const now = clock.now();
  clock.set(at);
  try {
    await ctx.prisma.orderCollection.create({
      data: {
        orderId: origin.id,
        state: "due",
        amountCents: await totalOf(origin.id),
        updatedAt: at,
      },
    });
    const { author, approver } = await team(ctx);
    const { proposalId } = await proposeSubstitution(author.agent, origin.id, {
      replaced: { sku: CROISSANT, quantity: 2 },
      replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2 },
      pricing: "as_ordered",
    });
    await approve(ctx, approver.agent, proposalId);
  } finally {
    clock.set(now);
  }
}

async function totalOf(orderId: string): Promise<number> {
  const { totalCents } = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { totalCents: true },
  });
  return totalCents;
}

/**
 * Un organisme public (forme juridique de l'État), qui exige un numéro
 * d'engagement à la commande ; sa fiche Chorus vérifiée au début du mois.
 */
export async function publicPayer(companyId: string): Promise<void> {
  await ctx.prisma.company.update({
    where: { id: companyId },
    data: { formeJuridique: "public_state", raisonSociale: "Caserne des Alpes" },
  });
  await ctx.prisma.companyChorusRouting.create({
    data: {
      companyId,
      commitmentRequired: true,
      serviceCodeRequired: true,
      defaultServiceCode: "SERV-RH",
      checkedOn: month.cycle().startsAt,
      checkedByStaffId: E2E_STAFF_ID,
    },
  });
}

/** Une commande pro à la carte, passée la veille de `at`, retirée puis payée à `at`. */
export async function paidCardOrder(
  customer: { readonly companyId: string; readonly ownerId: string },
  at: Date,
): Promise<PlacedTestOrder> {
  const placedAt = new Date(at.getTime() - DAY_MS);
  clock.set(placedAt);
  const order = await placeOrder(ctx, {
    buyerUserId: customer.ownerId,
    companyId: customer.companyId,
    settlement: "card",
    placedAt,
    forDay: dayOf(at),
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    lines: [
      { sku: CROISSANT, quantity: 6 },
      { sku: BAGUETTE, quantity: 2 },
    ],
  });
  clock.set(at);
  await ctx.app
    .get(CommandBus)
    .execute(new MarkOrderFulfilledCommand(order.orderNumber, E2E_STAFF_ID, at, "manual"));
  await settle();
  await cardPaid(ctx, order.paymentIntentId ?? "");
  await settle();
  return order;
}

/** Le jour de Paris d'un instant. */
function dayOf(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(at);
}

/** Un remboursement partiel constaté chez le prestataire, à l'horloge de la scène. */
export async function partialRefund(order: PlacedTestOrder, amountCents: number): Promise<void> {
  await recordCardEvent(ctx, (eventId) => ({
    kind: "refund",
    eventId,
    eventType: "refund.updated",
    providerRef: order.paymentIntentId ?? "",
    refundId: "re_compare_1",
    amountCents,
    currency: "eur",
    status: "succeeded",
    createdAt: clock.now(),
  }));
  await settle();
}
