import type { Prisma, PrismaClient } from "../../platform/database/client/client.js";

/**
 * **Ce qui tient une commande en `RESTRICT`, et qu'un semis doit retirer
 * avant elle** : les bons de livraison (plan E1) et leurs lignes, les
 * remises de panier (M2) — la remise d'un BL et la part d'une ligne tiennent
 * la remise de la commande, qui tient la commande —, ce que les gestes
 * d'après l'arrêt écrivent sous elle (le manque d'un envoi et sa décision,
 * l'historique d'une modification) et les projets de hausse. Même liste et
 * même ordre que la purge du scénario (`purgeCommerce`, `purgeOrderChildren`).
 *
 * Une seule liste pour les quatre semis qui retirent des commandes (reset,
 * retraits sans site, sous-comptes, factures, relus le 2026-11-01) : chacun
 * recopiait les deux lignes des BL, et aucun n'a suivi quand les remises de
 * panier sont arrivées. Le rechargement mourait en 409 « Une ressource liée
 * est introuvable » (`order_discounts_order_id_fkey`) dès qu'une commande hors
 * des journées du scénario portait une remise de point — ce qui dépend du jour
 * où l'on recharge.
 */
export async function dropOrderRestrictedChildren(
  prisma: PrismaClient,
  orders: Prisma.OrderWhereInput,
): Promise<void> {
  await prisma.deliveryNoteDiscount.deleteMany({ where: { note: { order: orders } } });
  await prisma.orderLineDiscount.deleteMany({ where: { orderDiscount: { order: orders } } });
  await prisma.orderDiscount.deleteMany({ where: { order: orders } });
  await prisma.orderItemLimitOverride.deleteMany({ where: { order: orders } });
  await prisma.orderReview.deleteMany({ where: { order: orders } });
  // Le récapitulatif maison tient les BL qu'il couvre.
  await prisma.inHouseRecapNote.deleteMany({ where: { deliveryNote: { order: orders } } });
  await prisma.deliveryNoteLine.deleteMany({ where: { note: { order: orders } } });
  await prisma.deliveryNoteVersion.deleteMany({ where: { note: { order: orders } } });
  await prisma.deliveryNote.deleteMany({ where: { order: orders } });
  // Le complément constaté après coup tient sa commande, son origine et, pour
  // un remplacement, la correction du bon d'origine : il part avant elle. Ses
  // paires le tiennent, et leur déclencheur refuse le DELETE hors
  // `orders.purge` — un réglage LOCAL, qui ne vit que dans une transaction.
  const supplements = { OR: [{ order: orders }, { originOrder: orders }] };
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL orders.purge = 'on'`;
    await tx.orderSupplementReplaced.deleteMany({ where: { link: supplements } });
  });
  await prisma.orderSupplement.deleteMany({ where: supplements });
  // Le livré corrigé tient sa commande ; une instruction retire aussi ses remplacées.
  await prisma.deliveryNoteCorrection.deleteMany({ where: { order: orders } });
  // Le reliquat tient sa commande d'origine et celle qui en est issue.
  await prisma.backorder.deleteMany({
    where: { OR: [{ originOrder: orders }, { convertedOrder: orders }] },
  });
  // La décision d'abord : elle tient le manque de son envoi.
  await prisma.orderShortfallDecision.deleteMany({ where: { order: orders } });
  await prisma.orderShortfall.deleteMany({ where: { order: orders } });
  await prisma.orderRevisionEntry.deleteMany({ where: { order: orders } });
  // La file des ventes aux particuliers à reprendre ; une vente, elle, reste.
  await prisma.unrecordedRetailSale.deleteMany({ where: { order: orders } });
  // Les projets de hausse par carte (plan S2) tiennent aussi la commande, et
  // leur déclencheur refuse le DELETE hors `orders.purge` — un réglage LOCAL,
  // qui ne vit que dans une transaction.
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL orders.purge = 'on'`;
    await tx.orderRevisionProposal.deleteMany({ where: { order: orders } });
  });
}
