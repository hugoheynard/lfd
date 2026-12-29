import type { Prisma } from "../../../../platform/database/client/client.js";
import { ORDER_GIFT_SELECT } from "../../infrastructure/order-gift.columns.js";

/** Les colonnes de `orders` qu'une révision réécrit — celles que l'historique garde. */
const REVISED_COLUMNS = {
  requestedDeliveryDate: true,
  fulfillmentMethod: true,
  deliveryZoneId: true,
  deliveryAddressSnapshot: true,
  deliveryAddressId: true,
  pickupAddress: true,
  fulfillment: true,
  note: true,
  // La méthode et les TTC des termes (plan du centime, § 7) : une composition
  // `exact_ht` remplacée garde ce que le particulier payait, taxe comprise.
  vatMethod: true,
  subtotalCents: true,
  discountCents: true,
  discountTtcCents: true,
  discountAdjustment: true,
  deliveryFeeCents: true,
  deliveryFeeTtcCents: true,
  deliveryFeeAdjustment: true,
  deliveryOffered: true,
  lateFeeCents: true,
  lateFeeAdjustment: true,
  deliveryVatMode: true,
  voucherDiscountCents: true,
  voucherTtcCents: true,
  vatCents: true,
  vatShares: true,
  totalCents: true,
  revisedAt: true,
  lines: {
    select: {
      sku: true,
      productNameSnapshot: true,
      unitPriceMillicents: true,
      vatRate: true,
      quantity: true,
      // L'unité de la quantité : une composition au poids archivée sans elle
      // se relirait en pièces (`vente-au-poids.md`, P3).
      saleUnit: true,
      lineTotalCents: true,
      unitPriceTtcCents: true,
      lineTotalTtcCents: true,
      basePriceMillicents: true,
      pricingSteps: true,
      pricingFloor: true,
      pricingFloored: true,
      pricingClampedToZero: true,
      pricingCommitment: true,
      pricingRejected: true,
      pricingGesture: true,
      allergens: true,
      pickupDiscountEligible: true,
      madeToOrder: true,
      giftOfferId: true,
      productId: true,
      categoryId: true,
    },
    orderBy: { sku: "asc" },
  },
  // Le cadeau rangé à part, que la révision remplace avec les lignes.
  gift: ORDER_GIFT_SELECT,
} as const;

/**
 * **La composition qu'une révision remplace, telle qu'elle était ÉCRITE** —
 * colonnes de `orders` et lignes complètes, sous les noms de leurs colonnes.
 *
 * Relue de la base plutôt que recomposée depuis le domaine : l'historique doit
 * garder ce qui était en base, trace de prix et allergènes compris, même ce
 * qu'aucun mapper d'aujourd'hui ne sait relire. Les dates passent en ISO, le
 * taux de TVA (décimal) en nombre : un JSON ne porte ni l'un ni l'autre.
 */
export async function revisedCompositionOf(
  prisma: Pick<Prisma.TransactionClient, "order">,
  orderId: string,
): Promise<Prisma.InputJsonObject> {
  const row = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: REVISED_COLUMNS,
  });
  const { lines, gift, requestedDeliveryDate, revisedAt, ...columns } = row;
  return {
    ...columns,
    requestedDeliveryDate:
      requestedDeliveryDate === null ? null : requestedDeliveryDate.toISOString().slice(0, 10),
    revisedAt: revisedAt === null ? null : revisedAt.toISOString(),
    lines: lines.map((line) => ({ ...line, vatRate: line.vatRate.toNumber() })),
    // Absent sans cadeau à part : l'archive d'une telle commande ne change pas de forme.
    ...(gift === null ? {} : { gift: { ...gift, vatRate: gift.vatRate.toNumber() } }),
  };
}
