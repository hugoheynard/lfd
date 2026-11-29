import type { ObservedCancellationPreviewView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ObservedOrderClosure } from "../../../../orders/cancellation/domain/ports/observed-order-closure.js";
import { PreviewObservedCancellationQuery } from "./preview-observed-cancellation.query.js";

/**
 * **L'aperçu d'une annulation constatée** : ce que le commerce ferait — le
 * `seen` que l'auteur proposera, le montant rendu, la ligne d'encaissement,
 * jusqu'où la commande est allée dans les ateliers et ce que deviendrait sa
 * marchandise —, ou le refus qu'il dirait. Sans verrou ni écriture : le port
 * que l'annulation publie (`ObservedOrderClosure.preview`), la même fonction
 * que le geste.
 *
 * @throws {OrderNotFoundError} @throws {ObservedKeptOrderRequiredError}
 * @throws {ObservedKeptOrderUnexpectedError}
 */
@QueryHandler(PreviewObservedCancellationQuery)
export class PreviewObservedCancellationHandler implements IQueryHandler<
  PreviewObservedCancellationQuery,
  ObservedCancellationPreviewView
> {
  constructor(private readonly closure: ObservedOrderClosure) {}

  async execute(query: PreviewObservedCancellationQuery): Promise<ObservedCancellationPreviewView> {
    const preview = await this.closure.preview(query.orderId, query.cause, query.keptOrderId);
    if (preview.kind === "refused") {
      return preview;
    }
    const { outcome, workshop, goods } = preview;
    return {
      kind: "closable",
      seen: { ...outcome.seen },
      refundCents: outcome.refundCents,
      closesCollection: outcome.closesCollection,
      carriesVoucher: outcome.carriesVoucher,
      workshopStage: workshop.workshopStage,
      packedAt: workshop.packedAt?.toISOString() ?? null,
      goods,
    };
  }
}
