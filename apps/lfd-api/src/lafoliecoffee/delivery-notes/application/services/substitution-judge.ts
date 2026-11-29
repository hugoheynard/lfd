import { Injectable } from "@nestjs/common";

import type { DeliveryNoteOrderProgress } from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import type { PreparedSupplement } from "../../../orders/supplement/domain/ports/delivered-supplement-placing.js";
import type { SubstitutionArticles } from "../../domain/ports/substitution.desk.js";
import {
  substitutionDepartingOf,
  substitutionOutcomeOf,
  type SubstitutionOutcome,
} from "../../domain/services/substitution-outcome.js";
import { DeliveredCorrectionJudge, type JudgedCorrection } from "./delivered-correction-judge.js";

/** Un remplacement jugé : la correction du bon, et l'issue entière. */
export interface JudgedSubstitution {
  readonly correction: JudgedCorrection;
  readonly outcome: SubstitutionOutcome<DeliveryNoteOrderProgress>;
}

/**
 * **Le juge du remplacement d'un article** (`plan-pointage-avant-facture.md`,
 * § 35, partie 7) — une règle, trois lecteurs : l'aperçu, la proposition et
 * le geste sous le verrou de la commande.
 *
 * Il ne recopie aucune règle : la commande passe d'abord le juge du livré
 * corrigé (`DeliveredCorrectionJudge.examine` : remise, un seul envoi, au
 * compte, ni décidée, ni engagée…), le livré se dérive de son bon remis moins
 * l'article remplacé, la correction se juge comme toute correction, et le
 * complément — que les commandes ont préparé par leur propre juge — se
 * compose avec le plafond par la fonction pure du remplacement.
 */
@Injectable()
export class SubstitutionJudge {
  constructor(private readonly corrections: DeliveredCorrectionJudge) {}

  /**
   * @throws {DeliveredCorrectionRefusedError} @throws {DeliveredInputInvalidError}
   * @throws {DeliveredCorrectionUnchangedError} @throws {SubstitutionRefusedError}
   */
  async judge(
    order: DeliveryNoteOrderProgress,
    articles: SubstitutionArticles,
    prepared: PreparedSupplement,
  ): Promise<JudgedSubstitution> {
    const note = await this.corrections.examine(order);
    const { departing, replaced } = substitutionDepartingOf(order, note, articles.replaced);
    const correction = await this.corrections.judgeOn(order, note, departing);
    const outcome = substitutionOutcomeOf(correction.outcome, replaced, {
      origin: prepared.origin,
      draft: prepared.draft,
    });
    return { correction, outcome };
  }
}
