import type { SubstitutionReadPricing } from "@lfd/contracts";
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
 * **Le juge du remplacement d'un article** (`le-pointage-et-les-rattrapages.md`, partie 7) — une règle, trois lecteurs : l'aperçu, la proposition et
 * le geste sous le verrou de la commande.
 *
 * Il ne recopie aucune règle : la commande passe d'abord le juge du livré
 * corrigé (`DeliveredCorrectionJudge.examine` : remise, un seul envoi, au
 * compte, ni décidée, ni engagée…), le livré se dérive de son bon remis moins
 * les articles remplacés, la correction se juge comme toute correction, et le
 * complément — que les commandes ont préparé par leur propre juge — se
 * compose avec le plafond du prix choisi par la fonction pure du
 * remplacement, sur le bon remis tel qu'il est avant la correction.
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
    pricing: SubstitutionReadPricing,
  ): Promise<JudgedSubstitution> {
    const note = await this.corrections.examine(order);
    // Lu AVANT `judgeOn` : le bon tel que la facture le compte aujourd'hui.
    const before = note.toState();
    const { departing, lines } = substitutionDepartingOf(
      order,
      note,
      articles.lines.map((line) => ({
        replaced: line.replaced,
        replacementSku: line.replacement.sku,
      })),
    );
    const correction = await this.corrections.judgeOn(order, note, departing);
    const outcome = substitutionOutcomeOf(
      correction.outcome,
      lines,
      { origin: prepared.origin, draft: prepared.draft },
      { pricing, before, discounts: correction.adjustments.discounts },
    );
    return { correction, outcome };
  }
}
