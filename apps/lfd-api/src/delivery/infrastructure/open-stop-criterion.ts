import type { Prisma } from "../../platform/database/client/client.js";
import { ORDER_STOP } from "./order-stop.js";

/**
 * **Ce qu'« arrêt ouvert » veut dire**, écrit une fois : un arrêt de commande
 * ni retiré ni clos, sur une tournée PARTIE, et rentrée — ou d'un jour
 * antérieur à `today` (jour de Paris). Le critère de « Non remis »
 * (`PrismaUndeliveredStopsReader`, relu le 2026-11-29) : la liste des
 * rattrapages (`PrismaOpenStopRowsReader`) et le taux de commandes sans
 * rattrapage (`PrismaOpenStopOrdersReader`) le partagent, pour dire la même
 * chose d'un même arrêt.
 */
export function openStopWhere(today: string): Prisma.DeliveryRoundStopWhereInput {
  return {
    ...ORDER_STOP,
    removedAt: null,
    closedAt: null,
    round: { departedAt: { not: null } },
    OR: [{ round: { returnedAt: { not: null } } }, { serviceDay: { lt: today } }],
  };
}
