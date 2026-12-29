import { Injectable } from "@nestjs/common";

import { EntityNames } from "../../../../legal-entities/channels/readings/index.js";
import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import {
  UNCLASSIFIED_ACTIVITY_ID,
  type AccountingActivity,
} from "../domain/entities/accounting-activity.js";
import { ManualInvoiceActivityNotFoundError } from "../domain/errors/manual-invoice-issuance-errors.js";
import { AccountingActivitiesReader } from "../domain/ports/accounting-activity.repository.js";
import { ManualInvoiceArticlesReader } from "../domain/ports/manual-invoice-article.repository.js";
import { calculateManualInvoice } from "../domain/services/manual-invoice-calculation.js";
import type { ManualInvoiceBody } from "../domain/services/manual-invoice-input.js";
import { offeredManualInvoice } from "../domain/services/offered-manual-invoice.js";
import {
  manualInvoiceInputOf,
  type ManualCalculationPayload,
} from "./manual-invoice-input-mapping.js";

/** L'activité et le nom de la société, relus. */
export interface ManualPieceContext {
  readonly activity: AccountingActivity;
  readonly entityName: string;
}

/** Ce qui se juge avant d'écrire : le contexte, et les montants calculés. */
export interface PreparedManualInvoice extends ManualPieceContext {
  readonly body: ManualInvoiceBody;
}

/** La saisie à calculer, l'activité et la société comprises. */
export type ManualPreparationPayload = ManualCalculationPayload & {
  readonly activityId?: string | undefined;
  readonly legalEntityId: string;
};

/**
 * **Prépare une pièce libre** — facture ou devis (`plan-facture-libre.md`,
 * § 2.8, § 2.9) : l'activité et la société relues, puis le calcul (ou
 * l'offerte), sans rien écrire. Partagé par l'émission et le devis : un
 * devis se calcule par l'arithmétique qui facturera.
 */
@Injectable()
export class ManualInvoicePreparation {
  constructor(
    private readonly activities: AccountingActivitiesReader,
    private readonly articles: ManualInvoiceArticlesReader,
    private readonly entities: EntityNames,
  ) {}

  /**
   * @throws {ManualInvoiceActivityNotFoundError} @throws {LegalEntityNotFoundError}
   * @throws {ManualInvoiceArticleUnavailableError} @throws {ManualInvoiceMixedActivitiesError}
   * @throws les refus du calcul, nommés.
   */
  async prepare(
    payload: ManualPreparationPayload,
    offered: boolean,
  ): Promise<PreparedManualInvoice> {
    const [context, articles] = await Promise.all([
      this.contextOf(payload.activityId ?? UNCLASSIFIED_ACTIVITY_ID, payload.legalEntityId),
      this.articles.active(),
    ]);
    const input = manualInvoiceInputOf(payload, context.activity, articles);
    const body = offered ? offeredManualInvoice(input) : calculateManualInvoice(input);
    return { ...context, body };
  }

  /**
   * L'activité et la société seulement — pour émettre des montants déjà
   * figés, sans les recalculer.
   *
   * @throws {ManualInvoiceActivityNotFoundError} @throws {LegalEntityNotFoundError}
   */
  async contextOf(activityId: string, legalEntityId: string): Promise<ManualPieceContext> {
    const [activities, names] = await Promise.all([
      this.activities.byIds([activityId]),
      this.entities.namesOf([legalEntityId]),
    ]);
    const activity = activities[0];
    if (activity === undefined) {
      throw new ManualInvoiceActivityNotFoundError(activityId);
    }
    const entityName = names.get(legalEntityId);
    if (entityName === undefined) {
      throw new LegalEntityNotFoundError(legalEntityId);
    }
    return { activity, entityName };
  }
}
