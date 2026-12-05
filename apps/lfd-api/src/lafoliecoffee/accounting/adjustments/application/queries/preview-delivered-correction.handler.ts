import type { DeliveredCorrectionPreviewView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DeliveredCorrectionDesk } from "../../../../delivery-notes/domain/ports/delivered-correction.desk.js";
import { PreviewDeliveredCorrectionQuery } from "./preview-delivered-correction.query.js";

/**
 * **L'aperçu d'un livré corrigé** : le bon remis et le bon corrigé ligne à
 * ligne, les deux totaux que l'auteur proposera (`seen`) — ou le refus que les
 * bons de livraison diraient. Sans verrou ni écriture : le guichet que les
 * bons publient (`DeliveredCorrectionDesk.preview`), la même fonction que le
 * geste.
 *
 * @throws {OrderNotFoundError} @throws {DeliveredInputInvalidError}
 */
@QueryHandler(PreviewDeliveredCorrectionQuery)
export class PreviewDeliveredCorrectionHandler implements IQueryHandler<
  PreviewDeliveredCorrectionQuery,
  DeliveredCorrectionPreviewView
> {
  constructor(private readonly desk: DeliveredCorrectionDesk) {}

  async execute(query: PreviewDeliveredCorrectionQuery): Promise<DeliveredCorrectionPreviewView> {
    const preview = await this.desk.preview(query.orderId, query.departing);
    if (preview.kind === "refused") {
      return preview;
    }
    return {
      kind: "correctable",
      seen: { ...preview.seen },
      noteNumber: preview.noteNumber,
      lines: preview.lines.map((line) => ({ ...line })),
      ...(preview.withoutMoney === null ? {} : { withoutMoney: { ...preview.withoutMoney } }),
    };
  }
}
