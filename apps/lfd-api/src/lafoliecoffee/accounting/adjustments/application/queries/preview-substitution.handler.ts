import type { SubstitutionPreviewView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SubstitutionDesk } from "../../../../delivery-notes/domain/ports/substitution.desk.js";
import { PreviewSubstitutionQuery } from "./preview-substitution.query.js";

/**
 * **L'aperçu d'un remplacement d'article** : le bon remis ligne à ligne avant
 * et après, le remplaçant au prix de la passation de la commande, la remise
 * qui le ramène au prix commandé (au prix d'origine), et ce que le client paie après
 * — ou le refus que les bons de livraison et les commandes diraient. Sans
 * verrou ni écriture : le guichet que les bons publient
 * (`SubstitutionDesk.preview`), la même fonction que le geste.
 *
 * @throws {OrderNotFoundError} commande inconnue.
 * @throws les refus de la porte du prix sur le remplaçant (article inconnu, réservé…).
 */
@QueryHandler(PreviewSubstitutionQuery)
export class PreviewSubstitutionHandler implements IQueryHandler<
  PreviewSubstitutionQuery,
  SubstitutionPreviewView
> {
  constructor(private readonly desk: SubstitutionDesk) {}

  async execute(query: PreviewSubstitutionQuery): Promise<SubstitutionPreviewView> {
    const preview = await this.desk.preview(query.orderId, query.articles, query.pricing);
    if (preview.kind === "refused") {
      return preview;
    }
    const { seen } = preview;
    return {
      kind: "possible",
      seen: {
        correction: { ...seen.correction },
        supplement: {
          totalHtCents: seen.supplement.totalHtCents,
          totalCents: seen.supplement.totalCents,
          unitPrices: seen.supplement.unitPrices.map((line) => ({ ...line })),
        },
        ceilingCents: seen.ceilingCents,
        pricing: query.pricing,
      },
      noteNumber: preview.noteNumber,
      correctionLines: preview.correctionLines.map((line) => ({ ...line })),
      receivedOn: preview.receivedOn,
      pricedAsOf: preview.pricedAsOf.toISOString(),
      pricedToday: preview.pricedToday,
      supplementLines: preview.supplementLines.map((line) => ({ ...line })),
      discountCents: preview.discountCents,
      totalAfterCents: preview.totalAfterCents,
      ...(preview.withoutMoney === null ? {} : { withoutMoney: { ...preview.withoutMoney } }),
    };
  }
}
