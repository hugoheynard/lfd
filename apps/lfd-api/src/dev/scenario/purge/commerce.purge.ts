import type { PurgeClient, ScenarioScope } from "./scenario-scope.js";

/**
 * **Le commerce du scénario** : ses commandes et leurs lignes, les clés de
 * passation de ses acheteurs, les alertes de compte et notifications staff
 * qu'elles ont levées, et le journal `day_change` de ses journées.
 *
 * Les clés de passation ne tiennent leur commande par AUCUNE clé étrangère
 * (la ligne naît avant elle) : sans cette coupe, chaque rechargement en
 * laissait trente-cinq de plus (mesuré le 2026-10-05). Les notifications ne
 * portent la commande que par son numéro, au bout de leur clé d'idempotence
 * (`notification:product.first_order:<numéro>`, relu le 2026-10-05).
 *
 * Les bons de livraison (plan E1, 2026-10-24) tiennent leur commande en
 * `RESTRICT` : ils partent avant elle, leurs lignes avant eux. Même clé, et
 * donc même ordre, pour ce que les gestes d'après l'arrêt du plan écrivent
 * sur une commande (relu dans le schéma le 2026-10-25) : la décision de
 * départ incomplet, les révisions de quantités (A2), la demande de
 * remboursement et le remboursement. Oubliée, la première faisait échouer
 * toute la remise (« Une ressource liée est introuvable », 2026-10-25).
 *
 * Les remises de panier (M2, 2026-10-31) suivent la même clé : la remise d'un
 * BL et la part d'une ligne tiennent la remise de la commande en `RESTRICT`,
 * qui tient la commande en `RESTRICT`. Elles partent donc dans cet ordre-là,
 * avant les BL et la commande (relu dans la migration le 2026-10-31). Le
 * contrôle différé des remises ne veille qu'aux insertions et mises à jour.
 *
 * @returns les lignes supprimées, dont les commandes à part.
 */
export async function purgeCommerce(
  tx: PurgeClient,
  scope: ScenarioScope,
): Promise<{ readonly rows: number; readonly orders: number }> {
  const orderIds = [...scope.orderIds];
  const lines = await tx.orderLine.count({ where: { orderId: { in: orderIds } } });
  const ofOrderNumbers = scope.orderNumbers.map((number) => ({
    idempotencyKey: { endsWith: `:${number}` },
  }));
  const counts = [
    await tx.orderIdempotency.deleteMany({ where: { userId: { in: [...scope.userIds] } } }),
    await tx.accountAlert.deleteMany({ where: { orderId: { in: orderIds } } }),
    await tx.staffNotification.deleteMany({
      where: ofOrderNumbers.length === 0 ? { id: { in: [] } } : { OR: ofOrderNumbers },
    }),
    await tx.orderDayChange.deleteMany({ where: { serviceDay: { in: [...scope.days] } } }),
    ...(await purgeOrderChildren(tx, orderIds)),
    await tx.deliveryNoteDiscount.deleteMany({ where: { note: { orderId: { in: orderIds } } } }),
    await tx.orderLineDiscount.deleteMany({
      where: { orderDiscount: { orderId: { in: orderIds } } },
    }),
    await tx.orderDiscount.deleteMany({ where: { orderId: { in: orderIds } } }),
    await tx.orderItemLimitOverride.deleteMany({ where: { orderId: { in: orderIds } } }),
    await tx.orderReview.deleteMany({ where: { orderId: { in: orderIds } } }),
    await tx.inHouseRecapNote.deleteMany({
      where: { deliveryNote: { orderId: { in: orderIds } } },
    }),
    await tx.deliveryNoteLine.deleteMany({ where: { note: { orderId: { in: orderIds } } } }),
    await tx.deliveryNoteVersion.deleteMany({ where: { note: { orderId: { in: orderIds } } } }),
    await tx.deliveryNote.deleteMany({ where: { orderId: { in: orderIds } } }),
    // Le livré corrigé tient sa commande ; une instruction retire aussi ses remplacées.
    await tx.deliveryNoteCorrection.deleteMany({ where: { orderId: { in: orderIds } } }),
  ];
  // Les lignes suivent la commande en cascade.
  const orders = await tx.order.deleteMany({ where: { id: { in: orderIds } } });
  return {
    rows: lines + orders.count + counts.reduce((total, { count }) => total + count, 0),
    orders: orders.count,
  };
}

/** Ce que les gestes d'après l'arrêt écrivent sous une commande, tenu en `RESTRICT`. */
async function purgeOrderChildren(
  tx: PurgeClient,
  orderIds: readonly string[],
): Promise<readonly { readonly count: number }[]> {
  const ofOrders = { orderId: { in: [...orderIds] } };
  return [
    // Le reliquat tient sa commande d'origine et celle qui en est issue.
    await tx.backorder.deleteMany({
      where: {
        OR: [{ originOrderId: { in: [...orderIds] } }, { convertedOrderId: { in: [...orderIds] } }],
      },
    }),
    // Le complément constaté après coup tient sa commande, son origine et,
    // pour un remplacement, la correction du bon d'origine, retirée plus loin.
    // Ses paires le tiennent : elles partent avant lui, sous `orders.purge`.
    await purgeSubstitutionPairs(tx, orderIds),
    await tx.orderSupplement.deleteMany({
      where: {
        OR: [{ orderId: { in: [...orderIds] } }, { originOrderId: { in: [...orderIds] } }],
      },
    }),
    // La décision d'abord : elle tient le manque de son envoi (LB).
    await tx.orderShortfallDecision.deleteMany({ where: ofOrders }),
    await tx.orderShortfall.deleteMany({ where: ofOrders }),
    await tx.orderRevisionEntry.deleteMany({ where: ofOrders }),
    // La file des ventes aux particuliers à reprendre ; une vente, elle, reste.
    await tx.unrecordedRetailSale.deleteMany({ where: ofOrders }),
    // Un projet de hausse ne s'efface pas (déclencheur `*_no_delete`), sauf
    // sous `orders.purge`, posé ici et mort avec la transaction (plan S2).
    await purgeRevisionProposals(tx, ofOrders),
    // Les remboursements par carte ne sont plus ici (plan M2, lot P1.c) :
    // `card-payment.purge.ts` les purge, après ce fichier. Les anciennes
    // tables `order_refund*` n'ont plus de clé vers `orders` ; leurs lignes
    // restent orphelines en dev jusqu'à P2, sans lecteur.
  ];
}

/** Les paires d'un remplacement : leur déclencheur refuse le DELETE, sauf sous `orders.purge`. */
async function purgeSubstitutionPairs(
  tx: PurgeClient,
  orderIds: readonly string[],
): Promise<{ readonly count: number }> {
  await tx.$executeRaw`SET LOCAL orders.purge = 'on'`;
  return tx.orderSupplementReplaced.deleteMany({
    where: {
      link: {
        OR: [{ orderId: { in: [...orderIds] } }, { originOrderId: { in: [...orderIds] } }],
      },
    },
  });
}

/** Les projets de hausse par carte (plan S2, §2.3) : le déclencheur cède à `orders.purge`. */
async function purgeRevisionProposals(
  tx: PurgeClient,
  ofOrders: { readonly orderId: { readonly in: string[] } },
): Promise<{ readonly count: number }> {
  await tx.$executeRaw`SET LOCAL orders.purge = 'on'`;
  return tx.orderRevisionProposal.deleteMany({ where: ofOrders });
}
