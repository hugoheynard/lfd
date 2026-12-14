import { Injectable } from "@nestjs/common";

import type { DeliveryNoteOrderProgress } from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import type { PreparedSupplement } from "../../../orders/supplement/domain/ports/delivered-supplement-placing.js";
import { isOfferRegime } from "../../../orders/domain/services/settlement-regime.js";
import type { DeliveryNote, DeliveryNoteState } from "../../domain/entities/delivery-note.js";
import { DeliveredCorrectionRefusedError } from "../../domain/errors/delivered-correction-errors.js";
import { DeliveryNoteRepository } from "../../domain/ports/delivery-note.repository.js";
import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { departingSourceOf } from "../../domain/services/departing-source.js";
import {
  ensureReviewInputHolds,
  reviewDepartingOf,
  takenBackOf,
  type DeliveredReviewRequest,
} from "../../domain/services/delivered-review-lines.js";
import {
  deliveredReviewOutcomeOf,
  type DeliveredReviewOutcome,
} from "../../domain/services/delivered-review-outcome.js";
import { offeredDepartureOf } from "../../domain/services/offered-departure.js";
import { DeliveredCorrectionJudge, type JudgedCorrection } from "./delivered-correction-judge.js";

/**
 * Les compléments préparés : `main` porte les remplaçants (et les articles en
 * plus quand un seul suffit) ; `extras`, les articles en plus à part, quand
 * les remplaçants sont ramenés au prix d'origine (`splitsSupplements`).
 */
export interface ReviewSupplements {
  readonly main: PreparedSupplement | null;
  readonly extras: PreparedSupplement | null;
}

function composableOf(prepared: PreparedSupplement | null) {
  return prepared === null ? null : { origin: prepared.origin, draft: prepared.draft };
}

/** Une revue jugée : la correction du bon (s'il change), l'issue entière, et ce que l'aperçu nomme. */
export interface JudgedReview {
  readonly correction: JudgedCorrection | null;
  readonly outcome: DeliveredReviewOutcome<DeliveryNoteOrderProgress>;
  readonly noteNumber: string;
  /** `AAAA-MM-JJ` : le jour de réception, celui du complément ; `null` s'il n'est pas lu. */
  readonly receivedOn: string | null;
}

/**
 * **Le juge de « Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`, § 2.7)
 * — une règle, trois lecteurs : l'aperçu, la proposition et le geste sous le
 * verrou de la commande.
 *
 * Il ne recopie aucune règle. Dès que la revue touche le bon (un livré, un
 * remplacement), la commande passe le juge du livré corrigé — remise, un seul
 * envoi, au compte, ni décidée, ni engagée, et le verrou du prix d'origine.
 * Le livré se dérive du bon remis, corrigé puis remplacé ; la correction se
 * juge comme toute correction ; le complément — que les commandes ont préparé
 * par leur propre juge — se compose par la fonction pure de la revue, avec
 * le bon corrigé comme état « avant » de la cible au prix d'origine. Une
 * revue qui n'ajoute que des articles en plus, ou des remplaçants d'articles
 * laissés au client, ne touche pas la base du bon : seul le juge du
 * complément la lit, et le verrou du prix d'origine ne la refuse pas.
 */
@Injectable()
export class DeliveredReviewJudge {
  constructor(
    private readonly corrections: DeliveredCorrectionJudge,
    private readonly notes: DeliveryNoteRepository,
  ) {}

  /**
   * @throws {DeliveredReviewInputInvalidError} @throws {DeliveredCorrectionRefusedError}
   * @throws {DeliveredInputInvalidError} @throws {DeliveredCorrectionUnchangedError}
   * @throws {OriginalPriceLockedError} @throws {SubstitutionRefusedError}
   */
  async judge(
    order: DeliveryNoteOrderProgress,
    review: DeliveredReviewRequest,
    prepared: ReviewSupplements,
  ): Promise<JudgedReview> {
    const replacementPricing = ensureReviewInputHolds(order.orderNumber, review);
    const supplement = composableOf(prepared.main);
    const extrasSupplement = composableOf(prepared.extras);
    const receivedOn = prepared.main?.receivedOn ?? prepared.extras?.receivedOn;
    const common = { reference: order.orderNumber, replacementPricing };
    if (review.corrections.length + takenBackOf(review.replacements).length === 0) {
      const note = await this.handedOverNoteOf(order);
      // Les remplacements laissés se jugent sur le bon ; il n'en perd rien.
      reviewDepartingOf(order, note, review);
      const state = note.toState();
      const outcome = deliveredReviewOutcomeOf<DeliveryNoteOrderProgress>({
        ...common,
        billableBeforeCents: state.terms?.totalCents ?? 0,
        correction: null,
        corrected: null,
        lines: [],
        supplement,
        extrasSupplement,
        discounts: [],
      });
      return {
        correction: null,
        outcome,
        noteNumber: note.number,
        receivedOn: receivedOn ?? state.receivedOn,
      };
    }
    const note = await this.corrections.examine(order);
    const { corrected, departing, lines } = reviewDepartingOf(order, note, review);
    const correction = await this.corrections.judgeOn(order, note, departing ?? []);
    const outcome = deliveredReviewOutcomeOf<DeliveryNoteOrderProgress>({
      ...common,
      billableBeforeCents: correction.outcome.billableBeforeCents,
      correction: correction.outcome,
      corrected: correctedNoteOf(order, note, corrected, correction),
      lines,
      supplement,
      extrasSupplement,
      discounts: correction.adjustments.discounts,
    });
    return {
      correction,
      outcome,
      noteNumber: note.number,
      receivedOn: receivedOn ?? order.receivedOn,
    };
  }

  /** Le bon remis vivant de la commande, pour une revue qui ne le change pas. */
  private async handedOverNoteOf(order: DeliveryNoteOrderProgress): Promise<DeliveryNote> {
    const note = (await this.notes.loadForOrders([order.orderId])).find(
      (one) => one.isLive && one.status === "handed_over",
    );
    if (note === undefined) {
      throw new DeliveredCorrectionRefusedError(order.orderNumber, {
        kind: "no_handed_over_note",
      });
    }
    return note;
  }
}

/**
 * Le bon APRÈS la correction du livré et AVANT les remplacements, calculé en
 * mémoire comme la correction le recompose (`departingSourceOf`, puis l'offre
 * pour une commande offerte ou interne). Sans correction, c'est le bon remis
 * tel qu'il est — la cible d'un remplacement seul, comme aujourd'hui.
 */
function correctedNoteOf(
  order: DeliveryNoteOrderProgress,
  note: DeliveryNote,
  corrected: readonly DepartingQuantity[] | null,
  correction: JudgedCorrection,
): Pick<DeliveryNoteState, "lines" | "terms" | "plannedAt"> {
  const state = note.toState();
  if (corrected === null) {
    return state;
  }
  const recomposed = departingSourceOf(order, {
    departing: corrected,
    adjustments: correction.adjustments,
  });
  const source = isOfferRegime(correction.regime)
    ? offeredDepartureOf(recomposed).source
    : recomposed;
  return { lines: source.lines, terms: source.terms, plannedAt: state.plannedAt };
}
