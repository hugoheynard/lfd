import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { OncePerIntent, type IntentCodec } from "../../../../platform/intent/once-per-intent.js";
import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import { OrderNotFoundError } from "../../../orders/domain/errors/order-errors.js";
import {
  OrderProgressForDeliveryNote,
  OrdersToReconcileDeliveryNotes,
} from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import {
  DeliveredSupplementPlacing,
  type SupplementQuote,
} from "../../../orders/supplement/domain/ports/delivered-supplement-placing.js";
import {
  supplementOfferedValueOf,
  type SupplementOutcome,
} from "../../../orders/supplement/domain/services/supplement-outcome.js";
import { DeliveredReviewSeenChangedError } from "../../domain/errors/delivered-review-errors.js";
import {
  DeliveredReviewDesk,
  type DeliveredReviewClosed,
  type DeliveredReviewDeskRequest,
  type DeliveredReviewPreview,
} from "../../domain/ports/delivered-review.desk.js";
import {
  ensureReviewInputHolds,
  keptOf,
  takenBackOf,
  type DeliveredReviewRequest,
  type ReviewExtra,
  type ReviewReplacement,
} from "../../domain/services/delivered-review-lines.js";
import {
  sameDeliveredReviewSeen,
  splitsSupplements,
} from "../../domain/services/delivered-review-outcome.js";
import { ensureDistinctReplacements, pairsOf } from "../../domain/services/substitution-lines.js";
import { withoutMoneyValueChangeOf } from "../../domain/services/without-money-value.js";
import { DeliveredCorrectionWriting } from "./delivered-correction-writing.js";
import {
  DeliveredReviewJudge,
  type JudgedReview,
  type ReviewSupplements,
} from "./delivered-review-judge.js";

/** Nom stable du geste au registre des intentions. */
export const REVIEW_DELIVERED_GESTURE = "delivery-notes.review-delivered";

/** La fiche d'un aperçu : la saisie de l'équipe exige un auteur, qui ne change rien au prix. */
const PREVIEW_STAFF = "preview";

/** Ce que la revue a écrit se range et se relit : un rejeu rend le même complément. */
const REVIEW_REPLAY: IntentCodec<DeliveredReviewClosed> = {
  write: (closed) => ({
    supplementOrderId: closed.supplementOrderId,
    supplementOrderNumber: closed.supplementOrderNumber,
  }),
  read: (record) => ({
    supplementOrderId: nullableStringOf(record["supplementOrderId"]),
    supplementOrderNumber: nullableStringOf(record["supplementOrderNumber"]),
  }),
};

function nullableStringOf(value: string | boolean | null | undefined): string | null {
  return typeof value === "string" ? value : null;
}

/**
 * L'implémentation de {@link DeliveredReviewDesk} (`plan-revoir-le-bon-remis.md`,
 * § 2.7). Une seule intention, une seule unité : le complément est tarifé
 * hors verrou, au jour de la passation de la commande ; puis, sous le verrou
 * de la ligne `orders`, la commande est relue, la revue rejugée, `seen`
 * comparé avant toute écriture, et les moitiés écrites — celles du livré
 * corrigé (`DeliveredCorrectionWriting`) et du complément
 * (`DeliveredSupplementPlacing`), sans refaire leurs règles.
 *
 * L'ordre des écritures est celui du remplacement : la correction, le
 * complément qui la nomme, puis le bon d'origine et son solde — la version
 * du bon se fige en dernier, sur le complément déjà écrit.
 */
@Injectable()
export class DeliveredReviewDesking extends DeliveredReviewDesk {
  constructor(
    private readonly orders: OrderProgressForDeliveryNote,
    private readonly locks: OrdersToReconcileDeliveryNotes,
    private readonly judge: DeliveredReviewJudge,
    private readonly supplements: DeliveredSupplementPlacing,
    private readonly corrections: DeliveredCorrectionWriting,
    private readonly intents: OncePerIntent,
    private readonly uow: UnitOfWork,
  ) {
    super();
  }

  async preview(orderId: string, review: DeliveredReviewRequest): Promise<DeliveredReviewPreview> {
    const order = await this.orders.progressOf(orderId);
    if (order === null) {
      throw new OrderNotFoundError(orderId);
    }
    try {
      const prepared = await this.preparedOf(order.orderNumber, orderId, review, PREVIEW_STAFF);
      return previewOf(await this.judge.judge(order, review, prepared), prepared);
    } catch (refusal) {
      if (refusal instanceof BusinessError) {
        return { kind: "refused", code: refusal.code, message: refusal.message };
      }
      throw refusal;
    }
  }

  close(request: DeliveredReviewDeskRequest): Promise<DeliveredReviewClosed> {
    return this.intents.runSealed(
      {
        actorId: request.intent.actorId,
        key: request.intent.key,
        gesture: REVIEW_DELIVERED_GESTURE,
        subject: intentSubject(
          request.orderId,
          request.review,
          request.reasonCode,
          request.reason,
          request.staffUserId,
          request.proposalId,
          request.seen,
        ),
      },
      REVIEW_REPLAY,
      (seal) => this.review(request, seal),
    );
  }

  private async review(
    request: DeliveredReviewDeskRequest,
    seal: (closed: DeliveredReviewClosed) => Promise<void>,
  ): Promise<DeliveredReviewClosed> {
    const quotes = await this.quotesOf(request.orderId, request.review, request.staffUserId);
    return this.uow.run(async () => {
      const order = await this.locks.lockProgressOf(request.orderId);
      if (order === null) {
        throw new OrderNotFoundError(request.orderId);
      }
      const prepared = await this.prepare(quotes);
      const judged = await this.judge.judge(order, request.review, prepared);
      if (!sameDeliveredReviewSeen(judged.outcome.seen, request.seen)) {
        throw new DeliveredReviewSeenChangedError(order.orderNumber);
      }
      const closed = await this.write(judged, prepared, request);
      await seal(closed);
      return closed;
    });
  }

  /**
   * La correction, le complément qui la nomme (et, au prix d'origine avec des
   * articles en plus, le complément de ceux-ci), puis le bon d'origine et son
   * solde. Le résultat nomme le complément des remplaçants, sinon le seul écrit.
   */
  private async write(
    judged: JudgedReview,
    prepared: ReviewSupplements,
    request: DeliveredReviewDeskRequest,
  ): Promise<DeliveredReviewClosed> {
    const { correction, outcome } = judged;
    const recorded =
      correction === null ? null : await this.corrections.record(correction, request);
    let closed: DeliveredReviewClosed = { supplementOrderId: null, supplementOrderNumber: null };
    if (prepared.main !== null && outcome.supplement !== null) {
      closed = await this.supplements.placeLocked(prepared.main, outcome.supplement, {
        ...placingOf(request),
        substitution:
          recorded === null ||
          outcome.replaced.length === 0 ||
          outcome.seen.replacementPricing === null
            ? undefined
            : {
                pairs: pairsOf(outcome.replaced, {
                  lines: takenBackOf(request.review.replacements),
                }),
                correctionId: recorded.id,
                ceilingCents: outcome.ceilingCents,
                pricing: outcome.seen.replacementPricing,
              },
      });
    }
    if (prepared.extras !== null && outcome.extrasSupplement !== null) {
      const extras = await this.supplements.placeLocked(
        prepared.extras,
        outcome.extrasSupplement,
        placingOf(request),
      );
      closed = closed.supplementOrderId === null ? extras : closed;
    }
    if (correction !== null && recorded !== null) {
      await this.corrections.apply(correction, recorded, request);
    }
    return closed;
  }

  /** Les compléments préparés hors verrou, pour l'aperçu. */
  private async preparedOf(
    reference: string,
    orderId: string,
    review: DeliveredReviewRequest,
    staffUserId: string,
  ): Promise<ReviewSupplements> {
    ensureReviewInputHolds(reference, review);
    // L'aperçu relit sans verrou : il n'écrit rien, le geste rejuge tout sous verrou.
    return this.prepare(await this.quotesOf(orderId, review, staffUserId));
  }

  private async prepare(quotes: ReviewQuotes): Promise<ReviewSupplements> {
    return {
      main: quotes.main === null ? null : await this.supplements.prepareLocked(quotes.main),
      extras: quotes.extras === null ? null : await this.supplements.prepareLocked(quotes.extras),
    };
  }

  /**
   * Les remplaçants puis les articles en plus, tarifés hors verrou au jour de
   * la passation de la commande — dans un complément, ou deux quand les
   * remplaçants repris sont ramenés au prix d'origine (`splitsSupplements`) :
   * le second porte alors les remplaçants laissés et les articles en plus.
   */
  private async quotesOf(
    orderId: string,
    review: DeliveredReviewRequest,
    staffUserId: string,
  ): Promise<ReviewQuotes> {
    // Avant la cotation : deux lignes du même remplaçant ne se tarifent pas en une.
    const order = await this.orders.progressOf(orderId);
    ensureDistinctReplacements(
      order?.orderNumber ?? orderId,
      review.replacements.map((line) => line.replacement.sku),
    );
    const replacementOf = ({ replacement }: ReviewReplacement) => replacement;
    const split = splitsSupplements(review);
    // Au prix d'origine, le remplaçant d'un article laissé se tarifie comme un
    // article en plus : la remise de plafond ne le ramène pas.
    const main = split
      ? takenBackOf(review.replacements).map(replacementOf)
      : [...review.replacements.map(replacementOf), ...review.extras];
    const extras = [...keptOf(review.replacements).map(replacementOf), ...review.extras];
    return {
      main: await this.quoteOf(orderId, main, staffUserId),
      extras: split ? await this.quoteOf(orderId, extras, staffUserId) : null,
    };
  }

  private quoteOf(
    orderId: string,
    lines: readonly ReviewExtra[],
    staffUserId: string,
  ): Promise<SupplementQuote | null> {
    return lines.length === 0
      ? Promise.resolve(null)
      : this.supplements.quote(
          orderId,
          lines.map(({ sku, quantity, saleUnit }) => ({ sku, quantity, saleUnit })),
          staffUserId,
        );
  }
}

/** Les cotations hors verrou, une par complément. */
interface ReviewQuotes {
  readonly main: SupplementQuote | null;
  readonly extras: SupplementQuote | null;
}

/** Ce que chaque complément écrit de la demande : qui, quelle proposition, quel motif. */
function placingOf(request: DeliveredReviewDeskRequest) {
  return {
    staffUserId: request.staffUserId,
    proposalId: request.proposalId,
    reasonCode: request.reasonCode,
    reason: request.reason,
  };
}

function offeredValueOf(supplement: SupplementOutcome | null): number {
  return supplement === null ? 0 : (supplementOfferedValueOf(supplement)?.valueCents ?? 0);
}

/** L'aperçu, tel que le guichet le rend. */
function previewOf(judged: JudgedReview, prepared: ReviewSupplements): DeliveredReviewPreview {
  const { outcome, correction } = judged;
  return {
    kind: "possible",
    seen: outcome.seen,
    noteNumber: judged.noteNumber,
    correctionLines: outcome.correction?.lines ?? [],
    receivedOn: judged.receivedOn,
    pricedAsOf: (prepared.main ?? prepared.extras)?.pricedAsOf ?? null,
    pricedToday: prepared.main?.pricedToday === true || prepared.extras?.pricedToday === true,
    supplementLines: [
      ...(outcome.supplement?.lines ?? []),
      ...(outcome.extrasSupplement?.lines ?? []),
    ],
    discountCents:
      (outcome.supplement?.discountCents ?? 0) + (outcome.extrasSupplement?.discountCents ?? 0),
    totalBeforeCents: outcome.totalBeforeCents,
    totalAfterCents: outcome.totalAfterCents,
    withoutMoney:
      correction === null || outcome.correction === null
        ? null
        : withoutMoneyValueChangeOf(
            correction.regime,
            outcome.correction,
            offeredValueOf(outcome.supplement) + offeredValueOf(outcome.extrasSupplement),
          ),
  };
}
