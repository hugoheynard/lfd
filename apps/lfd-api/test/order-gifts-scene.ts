import type { GiftOfferCreated, GiftOfferPayload, GiftOfferView } from "@lfd/backoffice-contracts";
import type { CustomerOrderDetailView } from "@lfd/contracts";

import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { daysAgo, E2E_STAFF_SUB, jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { noelBody, OPERATIONS } from "./operations-at-commerce-scene.js";
import { pickupSite, placeOrder, type OrderSeed, type PlacedTestOrder } from "./order-factory.js";
import { BREAD, JUICE, PASTRY, threeRateLabels } from "./retail-sales-scene.js";

/**
 * La scène des cadeaux de commande
 * (`documentation/promotions/plan-cadeaux-de-commande.md`), dans les conditions de
 * la galette : l'article qui donne droit au cadeau est à 5,5 %, l'article offert à
 * 20 % et masqué aux particuliers. Tout passe par les vraies routes de l'équipe.
 */

export const GIFT_OFFERS = "/admin/gift-offers";
/** À 5,5 % : il joue la galette, dans la sélection de l'opération. */
export const GALETTE = BREAD;
/** À 10 % : un article ordinaire, sans droit au cadeau. */
export const OTHER = PASTRY;
/** À 20 %, masqué au public : il joue le cidre. */
export const CIDER = JUICE;
/** Le même article, dans les scènes où il est la déclinaison VENDUE du cidre. */
export const SOLD_CIDER = OTHER;
export const OPERATION = "galette";

export function offerBody(over: Partial<GiftOfferPayload> = {}): GiftOfferPayload {
  return {
    itemSku: CIDER,
    rule: "per_item",
    orderLimit: 500,
    maxGifts: null,
    audience: "public",
    operationKey: OPERATION,
    startsAt: daysAgo(1),
    endsAt: null,
    ...over,
  };
}

const staff = (ctx: E2eContext) => ctx.asSub(E2E_STAFF_SUB);

/** Les trois taux, l'opération annoncée et sans fin, le cidre masqué au public. */
export async function giftDecor(ctx: E2eContext): Promise<void> {
  await threeRateLabels(ctx);
  await mask(ctx, "public", true);
  await staff(ctx)
    .post(OPERATIONS)
    .send(
      noelBody({
        key: OPERATION,
        announceFrom: daysAgo(2),
        orderUntil: null,
        pickupFrom: serviceDay(-2),
        pickupUntil: null,
      }),
    )
    .expect(201);
  await staff(ctx)
    .put(`${OPERATIONS}/${OPERATION}/selection`)
    .send({ skus: [GALETTE] })
    .expect(200);
}

/** Masque le cidre à une clientèle, ou l'y remet. */
export async function mask(
  ctx: E2eContext,
  audience: "pro" | "public",
  hidden: boolean,
): Promise<void> {
  await staff(ctx).put(`/admin/catalog/${CIDER}/masking`).send({ audience, hidden }).expect(204);
  ctx.app.get(PricingMaterialsCache).invalidate();
}

/** Le cidre « Équipe seulement » : en vente en ligne pour personne, à offrir à tous. */
export async function staffOnly(ctx: E2eContext): Promise<void> {
  await mask(ctx, "public", false);
  await staff(ctx)
    .put(`/admin/catalog/${CIDER}/order-access`)
    .send({ access: "staff_only" })
    .expect(204);
}

export async function createOffer(
  ctx: E2eContext,
  over: Partial<GiftOfferPayload> = {},
): Promise<string> {
  const response = await staff(ctx)
    .post(GIFT_OFFERS)
    .set(INTENT_KEY, freshIntent())
    .send(offerBody(over))
    .expect(201);
  return jsonBody<GiftOfferCreated>(response).id;
}

export async function offerView(ctx: E2eContext, id: string): Promise<GiftOfferView> {
  return jsonBody<GiftOfferView>(await staff(ctx).get(`${GIFT_OFFERS}/${id}`).expect(200));
}

/**
 * L'article ordinaire devient une autre déclinaison du cidre, vendue pendant
 * l'opération : deux SKU, un seul produit.
 */
export async function sellCider(ctx: E2eContext): Promise<void> {
  const { productId, productSku } = await ctx.prisma.catalogItem.findUniqueOrThrow({
    where: { sku: CIDER },
    select: { productId: true, productSku: true },
  });
  await ctx.prisma.catalogItem.update({
    where: { sku: SOLD_CIDER },
    data: { productId, productSku, isDefault: false },
  });
  await staff(ctx)
    .put(`${OPERATIONS}/${OPERATION}/selection`)
    .send({ skus: [GALETTE, SOLD_CIDER] })
    .expect(200);
}

let sequence = 0;

export interface TestCustomer {
  readonly id: string;
  readonly sub: string;
}

/** Un particulier neuf : son `sub` est son jeton. */
export async function customer(ctx: E2eContext): Promise<TestCustomer> {
  sequence += 1;
  const sub = `auth0|cadeau-${String(sequence)}`;
  const email = `cadeau-${String(sequence)}@test.fr`;
  const user = await createUser(ctx.prisma, { auth0Sub: sub, email });
  return { id: user.id, sub };
}

/** Un pro au compte, et son acheteur. */
export async function accountCustomer(
  ctx: E2eContext,
): Promise<TestCustomer & { readonly companyId: string }> {
  const buyer = await customer(ctx);
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  return { ...buyer, companyId: company.id };
}

/** Une commande par le bus, sans cadeau attendu — ce qu'envoie un ancien écran. */
export async function order(
  ctx: E2eContext,
  buyerUserId: string,
  over: Partial<OrderSeed> = {},
): Promise<PlacedTestOrder> {
  return placeOrder(ctx, {
    buyerUserId,
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    lines: [{ sku: GALETTE, quantity: 3 }],
    ...over,
  });
}

/**
 * Les lignes de la commande, `sku × quantité`, le cadeau marqué d'un `*` sous l'une ou
 * l'autre forme ; le payé d'un article avant son offert.
 */
export async function linesOf(ctx: E2eContext, orderId: string): Promise<readonly string[]> {
  const rows = await ctx.prisma.orderLine.findMany({
    where: { orderId },
    select: { sku: true, quantity: true, giftOfferId: true },
    orderBy: { sku: "asc" },
  });
  const apart = await apartGiftOf(ctx, orderId);
  const all = [
    ...rows.map((row) => ({ ...row, gift: row.giftOfferId !== null })),
    ...(apart === null ? [] : [{ ...apart, gift: true }]),
  ];
  return all
    .sort((a, b) => (a.sku === b.sku ? 0 : a.sku < b.sku ? -1 : 1))
    .map((row) => `${row.sku}×${String(row.quantity)}${row.gift ? "*" : ""}`);
}

/** Combien de commandes portent un cadeau, annulées comprises, sous les deux formes. */
export async function giftedOrders(ctx: E2eContext): Promise<number> {
  const among = await ctx.prisma.orderLine.count({ where: { giftOfferId: { not: null } } });
  return among + (await ctx.prisma.orderGift.count());
}

/**
 * **Une commande d'avant** : son cadeau, rangé à part par la passation, passe parmi ses
 * lignes, marqué et sans valeur — ce qu'écrivait la passation avant `order_gifts`. Aucune
 * route ne sait plus le faire, et la production en porte.
 */
export async function amongLines(ctx: E2eContext, orderId: string): Promise<void> {
  const { offerId, allergens, ...gift } = await ctx.prisma.orderGift.delete({
    where: { orderId },
    omit: { valueMillicents: true, valueTtcCents: true },
  });
  const { companyId } = await ctx.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  const sealed = companyId === null ? 0 : null;
  await ctx.prisma.orderLine.create({
    data: {
      ...gift,
      ...(allergens === null ? {} : { allergens }),
      giftOfferId: offerId,
      unitPriceMillicents: 0,
      lineTotalCents: 0,
      unitPriceTtcCents: sealed,
      lineTotalTtcCents: sealed,
    },
  });
}

export async function detailOf(
  ctx: E2eContext,
  sub: string,
  orderId: string,
): Promise<CustomerOrderDetailView> {
  return jsonBody<CustomerOrderDetailView>(
    await ctx.asSub(sub).get(`/orders/${orderId}`).expect(200),
  );
}

/**
 * Tout ce que la commande a figé d'argent, lignes offertes exceptées : deux
 * commandes du même panier, avec et sans cadeau, doivent rendre la même chose.
 */
export async function moneyOf(ctx: E2eContext, orderId: string) {
  const row = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { lines: { where: { giftOfferId: null }, orderBy: { sku: "asc" } }, discounts: true },
  });
  return {
    subtotalCents: row.subtotalCents,
    discountCents: row.discountCents,
    discountTtcCents: row.discountTtcCents,
    deliveryFeeCents: row.deliveryFeeCents,
    freeDeliveryWaivedCents: row.freeDeliveryWaivedCents,
    vatCents: row.vatCents,
    vatShares: row.vatShares,
    ttcByRate: row.ttcByRate,
    totalCents: row.totalCents,
    discounts: row.discounts.map((one) => one.amountCents),
    lines: row.lines.map((line) => ({
      sku: line.sku,
      quantity: line.quantity,
      unitPriceMillicents: line.unitPriceMillicents,
      lineTotalCents: line.lineTotalCents,
      lineTotalTtcCents: line.lineTotalTtcCents,
      eligible: line.pickupDiscountEligible,
      pricingSteps: line.pricingSteps,
    })),
  };
}

/** Le prix hors taxe d'un article change, pour les deux clientèles. */
export async function repriced(ctx: E2eContext, sku: string, htMillicents: number): Promise<void> {
  await ctx.prisma.catalogItem.update({
    where: { sku },
    data: {
      priceMillicents: htMillicents,
      publicByContext: { takeaway: { vatRatePercent: 10, htMillicents } },
    },
  });
  ctx.app.get(PricingMaterialsCache).invalidate();
}

/** Un cadeau rangé à part de ce que le client paie. */
export interface ApartGift {
  readonly offerId: string;
  readonly sku: string;
  readonly quantity: number;
}

/**
 * Pose un cadeau à part sur une commande **semée**, que la passation n'a pas composée :
 * les scènes de livraison et de correction, qui datent leurs commandes d'hier. Partout
 * ailleurs, `order` l'écrit. À la valeur de la ligne payée ; sans valeur quand l'article
 * n'est qu'offert.
 */
export async function giveApart(ctx: E2eContext, orderId: string, gift: ApartGift): Promise<void> {
  const paid = await ctx.prisma.orderLine.findUnique({
    where: { orderId_sku: { orderId, sku: gift.sku } },
  });
  const item =
    paid === null
      ? await ctx.prisma.catalogItem.findUniqueOrThrow({ where: { sku: gift.sku } })
      : null;
  await ctx.prisma.orderGift.create({
    data: {
      orderId,
      offerId: gift.offerId,
      sku: gift.sku,
      productNameSnapshot: paid?.productNameSnapshot ?? item?.name ?? "",
      vatRate: paid?.vatRate ?? item?.vatRatePercent ?? 0,
      quantity: gift.quantity,
      productId: paid?.productId ?? item?.productId ?? null,
      categoryId: paid?.categoryId ?? item?.categoryId ?? null,
      madeToOrder: paid?.madeToOrder ?? null,
      valueMillicents: paid?.unitPriceMillicents ?? null,
      valueTtcCents: paid?.unitPriceTtcCents ?? null,
    },
  });
}

/** Le cadeau rangé à part de la commande : l'article, combien, et sa valeur — ou `null`. */
export async function apartGiftOf(ctx: E2eContext, orderId: string) {
  return ctx.prisma.orderGift.findUnique({
    where: { orderId },
    select: { sku: true, quantity: true, valueMillicents: true, valueTtcCents: true },
  });
}
