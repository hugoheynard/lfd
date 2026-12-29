import type { ManualInvoiceCalculationView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { UNCLASSIFIED_ACTIVITY_ID } from "../../domain/entities/accounting-activity.js";
import { ManualInvoiceActivityNotFoundError } from "../../domain/errors/manual-invoice-issuance-errors.js";
import { AccountingActivitiesReader } from "../../domain/ports/accounting-activity.repository.js";
import { ManualInvoiceArticlesReader } from "../../domain/ports/manual-invoice-article.repository.js";
import { calculateManualInvoice } from "../../domain/services/manual-invoice-calculation.js";
import { offeredManualInvoice } from "../../domain/services/offered-manual-invoice.js";
import { manualCalculationViewOf } from "../manual-invoice-calculation-view.js";
import { manualInvoiceInputOf } from "../manual-invoice-input-mapping.js";
import { PreviewManualInvoiceQuery } from "./preview-manual-invoice.query.js";

/**
 * **L'aperçu d'une facture libre** (`plan-facture-libre.md`, § 2.7) : le
 * calcul que l'émission fera — lignes, groupes, remises, frais, ventilation
 * par taux, totaux — ou le refus qu'elle opposerait, nommé. Rien n'est écrit :
 * l'écran affiche les totaux en direct avec l'arithmétique qui facturera.
 *
 * L'acheteur, l'entité et le moyen ne changent pas les montants : ils ne
 * sont pas lus, et leurs refus restent ceux de l'émission.
 *
 * @throws {ManualInvoiceActivityNotFoundError} @throws {ManualInvoiceArticleUnavailableError}
 * @throws {ManualInvoiceMixedActivitiesError} @throws les refus du calcul, nommés.
 */
@QueryHandler(PreviewManualInvoiceQuery)
export class PreviewManualInvoiceHandler implements IQueryHandler<
  PreviewManualInvoiceQuery,
  ManualInvoiceCalculationView
> {
  constructor(
    private readonly activities: AccountingActivitiesReader,
    private readonly articles: ManualInvoiceArticlesReader,
  ) {}

  async execute({ payload }: PreviewManualInvoiceQuery): Promise<ManualInvoiceCalculationView> {
    const activityId = payload.activityId ?? UNCLASSIFIED_ACTIVITY_ID;
    const [activities, articles] = await Promise.all([
      this.activities.byIds([activityId]),
      this.articles.active(),
    ]);
    const activity = activities[0];
    if (activity === undefined) {
      throw new ManualInvoiceActivityNotFoundError(activityId);
    }
    const input = manualInvoiceInputOf(payload, activity, articles);
    const body =
      payload.offered === true ? offeredManualInvoice(input) : calculateManualInvoice(input);
    return manualCalculationViewOf(body);
  }
}
