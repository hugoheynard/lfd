import type { DeliveredSupplementPreviewView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DeliveredSupplementDesk } from "../../../../orders/supplement/domain/ports/delivered-supplement.desk.js";
import { PreviewDeliveredSupplementQuery } from "./preview-delivered-supplement.query.js";

/**
 * **L'aperçu d'un complément constaté après coup** : ses lignes au prix de
 * la passation de l'origine, sans frais de port, le jour où il sera remis, et
 * les deux totaux que l'auteur proposera (`seen`) — ou le refus que les
 * commandes diraient. Sans verrou ni écriture : le guichet que les commandes
 * publient (`DeliveredSupplementDesk.preview`), la même fonction que le geste.
 *
 * @throws {OrderNotFoundError} commande inconnue.
 * @throws les refus de la porte du prix sur la saisie (article inconnu, réservé…).
 */
@QueryHandler(PreviewDeliveredSupplementQuery)
export class PreviewDeliveredSupplementHandler implements IQueryHandler<
  PreviewDeliveredSupplementQuery,
  DeliveredSupplementPreviewView
> {
  constructor(private readonly desk: DeliveredSupplementDesk) {}

  async execute(query: PreviewDeliveredSupplementQuery): Promise<DeliveredSupplementPreviewView> {
    const preview = await this.desk.preview(query.orderId, query.lines);
    if (preview.kind === "refused") {
      return preview;
    }
    return {
      kind: "possible",
      seen: {
        totalHtCents: preview.seen.totalHtCents,
        totalCents: preview.seen.totalCents,
        unitPrices: preview.seen.unitPrices.map((line) => ({ ...line })),
      },
      originOrderNumber: preview.originOrderNumber,
      receivedOn: preview.receivedOn,
      pricedAsOf: preview.pricedAsOf.toISOString(),
      pricedToday: preview.pricedToday,
      lines: preview.lines.map((line) => ({ ...line })),
      discountCents: preview.discountCents,
      ...(preview.withoutMoney === null ? {} : { withoutMoney: { ...preview.withoutMoney } }),
    };
  }
}
