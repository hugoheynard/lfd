import type { SubstitutionPricing } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import type { DeliveryNoteOrderProgress } from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import type { PreparedSupplement } from "../../../orders/supplement/domain/ports/delivered-supplement-placing.js";
import { isOfferRegime } from "../../../orders/domain/services/settlement-regime.js";
import type { DepartingGesture } from "../../../orders/domain/value-objects/departing-gesture.js";
import type { MovableGestureOrder } from "../../../orders/supplement/domain/ports/movable-gesture-orders.reader.js";
import type { DeliveryNote, DeliveryNoteState } from "../../domain/entities/delivery-note.js";
import { DeliveredCorrectionRefusedError } from "../../domain/errors/delivered-correction-errors.js";
import { DeliveredReviewInputInvalidError } from "../../domain/errors/delivered-review-errors.js";
import { DeliveryNoteRepository } from "../../domain/ports/delivery-note.repository.js";
import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { departingSourceOf } from "../../domain/services/departing-source.js";
import {
  departedOf,
  mixedSharesOf,
  type ArticleShare,
} from "../../domain/services/offered-share.js";
import {
  ceilingBaselineOf,
  ensureReviewInputHolds,
  reviewDepartingOf,
  takenBackOf,
  type DeliveredReviewRequest,
  type DeliveredReviewSaid,
} from "../../domain/services/delivered-review-lines.js";
import { ensureOfferedNotBilled } from "../../domain/services/substitution-lines.js";
import { resolvedReviewOf } from "../../domain/services/delivered-review-missing.js";
import {
  deliveredReviewOutcomeOf,
  type DeliveredReviewOutcome,
} from "../../domain/services/delivered-review-outcome.js";
import { offeredDepartureOf } from "../../domain/services/offered-departure.js";
import { gesturesSeenOf } from "../../domain/services/review-gestures-seen.js";
import {
  invoicedPretaxCentsOf,
  type InvoicedNoteContext,
} from "../../domain/services/substitution-invoice-target.js";
import { DeliveredCorrectionJudge, type JudgedCorrection } from "./delivered-correction-judge.js";
import { ReviewGestureJudge } from "./review-gesture-judge.js";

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
  /** Les lignes du bon remis, telles qu'il est avant la revue. */
  readonly noteLines: DeliveryNoteState["lines"];
  /**
   * Ce que la facture du mois compte du bon, HT, avant et après la revue
   * (compléments exclus) ; `null` : un bon sans en-tête, que la facture ne lit pas.
   */
  readonly noteInvoiced: ReviewNoteInvoiced | null;
  /** La revue résolue : les manquants de chaque repris déduits du livré dit. */
  readonly review: DeliveredReviewRequest;
  /** Le commandé de chaque article, toutes lignes de la commande sommées. */
  readonly ordered: ReadonlyMap<string, number>;
  /** Le partage commandé des articles payés ET offerts. */
  readonly orderedShares: ReadonlyMap<string, ArticleShare>;
  /** Les gestes du bon, avant et après la revue, et les compléments qu'elle ramène. */
  readonly gestures: JudgedGestures;
}

/** Les gestes d'une revue jugée. */
export interface JudgedGestures {
  readonly before: readonly DepartingGesture[];
  readonly after: readonly DepartingGesture[];
  readonly moved: readonly MovableGestureOrder[];
}

/** Le bon, HT, tel que la facture le compte : avant la revue, et corrigé puis remplacé. */
export interface ReviewNoteInvoiced {
  readonly beforeCents: number;
  readonly afterCents: number;
}

/**
 * **Le juge de « Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`, § 2.7)
 * — une règle, trois lecteurs : l'aperçu, la proposition et le geste sous le
 * verrou de la commande.
 *
 * Il ne recopie aucune règle. Dès que la revue touche le bon (un livré, un
 * remplacement, un geste commercial posé, modifié ou retiré, un complément
 * ramené), la commande passe le juge du livré corrigé — remise, un seul
 * envoi, au compte, ni décidée, ni engagée, et le verrou du prix d'origine.
 * Le livré se dérive du bon remis, corrigé puis remplacé, et les gestes se
 * mesurent sur ce qui reste ; la correction se juge comme toute correction ; le
 * complément — que les commandes ont préparé par leur propre juge — se compose
 * par la fonction pure de la revue, avec le bon corrigé comme état « avant » de
 * la cible au prix d'origine. Une revue qui n'ajoute que des articles en plus,
 * ou des remplaçants d'articles laissés au client, ne touche pas la base du
 * bon : seul le juge du complément la lit, et le verrou du prix d'origine ne la
 * refuse pas — même si elle redit les gestes en place.
 */
@Injectable()
export class DeliveredReviewJudge {
  constructor(
    private readonly corrections: DeliveredCorrectionJudge,
    private readonly notes: DeliveryNoteRepository,
    private readonly gestures: ReviewGestureJudge,
  ) {}

  /**
   * @throws {DeliveredReviewInputInvalidError} @throws {DeliveredCorrectionRefusedError}
   * @throws {DeliveredInputInvalidError} @throws {DeliveredCorrectionUnchangedError}
   * @throws {OriginalPriceLockedError} @throws {SubstitutionRefusedError}
   * @throws {MovedGestureOrderRefusedError} et les refus de prix d'un geste.
   */
  async judge(
    order: DeliveryNoteOrderProgress,
    said: DeliveredReviewSaid,
    prepared: ReviewSupplements,
  ): Promise<JudgedReview> {
    const replacementPricing = ensureReviewInputHolds(order.orderNumber, said);
    const touchesNote =
      said.corrections.length + takenBackOf(said.replacements).length > 0 ||
      (await this.gestures.touches(order.orderId, said));
    if (touchesNote) {
      return this.judgeNote(order, said, prepared, replacementPricing);
    }
    if (said.replacements.length + said.extras.length === 0) {
      // Les gestes redits sont ceux que le bon porte déjà : rien ne change.
      throw new DeliveredReviewInputInvalidError(order.orderNumber, { kind: "nothing_to_review" });
    }
    return this.judgeBeside(order, said, prepared, replacementPricing);
  }

  /** Une revue qui ne touche pas le bon : des articles en plus, des remplaçants d'originaux laissés. */
  private async judgeBeside(
    order: DeliveryNoteOrderProgress,
    said: DeliveredReviewSaid,
    prepared: ReviewSupplements,
    replacementPricing: SubstitutionPricing | null,
  ): Promise<JudgedReview> {
    const note = await this.handedOverNoteOf(order);
    const state = note.toState();
    const review = resolvedReviewOf(order, state.lines, said);
    // Les remplacements laissés se jugent sur le bon ; il n'en perd rien.
    reviewDepartingOf(order, note, review);
    const { discounts } = await this.corrections.adjustmentsOf(order);
    const context = contextOf(order, state, discounts);
    const unchanged = state.terms === null ? null : invoicedPretaxCentsOf(context, state);
    const live = await this.corrections.liveGesturesOf(order.orderId);
    return {
      correction: null,
      outcome: deliveredReviewOutcomeOf<DeliveryNoteOrderProgress>({
        reference: order.orderNumber,
        replacementPricing,
        billableBeforeCents: state.terms?.totalCents ?? 0,
        correction: null,
        corrected: null,
        lines: [],
        supplement: composableOf(prepared.main),
        extrasSupplement: composableOf(prepared.extras),
        discounts: [],
      }),
      noteNumber: note.number,
      receivedOn: receivedOnOf(prepared) ?? state.receivedOn,
      noteLines: state.lines,
      noteInvoiced: unchanged === null ? null : { beforeCents: unchanged, afterCents: unchanged },
      review,
      ordered: orderedOf(order),
      orderedShares: mixedSharesOf(order.lines),
      gestures: { before: live, after: live, moved: [] },
    };
  }

  /** Une revue qui change le bon : son livré, ses gestes, ou les deux. */
  private async judgeNote(
    order: DeliveryNoteOrderProgress,
    said: DeliveredReviewSaid,
    prepared: ReviewSupplements,
    replacementPricing: SubstitutionPricing | null,
  ): Promise<JudgedReview> {
    const note = await this.corrections.examine(order);
    const state = note.toState();
    const wanted = await this.gestures.wantedOf(order, said);
    const { moved, broughtBack } = wanted;
    const movedOrderIds = moved.map((one) => one.orderId);
    const review = resolvedReviewOf(order, state.lines, said, broughtBack);
    const { corrected, departing, lines } = reviewDepartingOf(order, note, review, broughtBack);
    if (corrected !== null) {
      await this.corrections.ensureNotOnGestureSupplement(order, note, corrected, movedOrderIds);
    }
    const delivered = departing ?? deliveredListOf(note);
    const gestures = await this.gestures.pricedOf(order, delivered, wanted);
    const correction = await this.corrections.judgeOn(order, note, delivered, {
      gestures,
      movedOrderIds,
    });
    const { baseline, substituted } = ceilingBaselineOf(review, corrected, departing, lines);
    // Les repris tarifés à part, au prix du remplaçant.
    ensureOfferedNotBilled(
      order.orderNumber,
      lines.filter((line) => !substituted.includes(line)),
      false,
    );
    const gestured = wanted.live.length + gestures.length > 0;
    const context = contextOf(order, state, correction.adjustments.discounts);
    return {
      correction,
      outcome: deliveredReviewOutcomeOf<DeliveryNoteOrderProgress>({
        reference: order.orderNumber,
        replacementPricing,
        billableBeforeCents: correction.outcome.billableBeforeCents,
        correction: correction.outcome,
        // Sans ses gestes des deux côtés : la cible au prix d'origine les ignore.
        corrected: gestured
          ? ungesturedNoteOf(order, note, baseline ?? deliveredListOf(note), correction)
          : correctedNoteOf(order, note, baseline, correction),
        ...(gestured
          ? { withoutGestures: ungesturedNoteOf(order, note, delivered, correction) }
          : {}),
        lines: substituted,
        supplement: composableOf(prepared.main),
        extrasSupplement: composableOf(prepared.extras),
        discounts: correction.adjustments.discounts,
        gestures: gesturesSeenOf(wanted.live, gestures, moved.map(movedSeenOf)),
      }),
      noteNumber: note.number,
      receivedOn: receivedOnOf(prepared) ?? order.receivedOn,
      noteLines: state.lines,
      // Un bon sans en-tête (d'avant E4a) ne se lit pas par la facture : pas de chiffres HT.
      noteInvoiced:
        state.terms === null
          ? null
          : {
              beforeCents: invoicedPretaxCentsOf(context, state),
              // Le bon corrigé ET remplacé : celui que la correction réécrit.
              afterCents: invoicedPretaxCentsOf(context, correction.outcome.source),
            },
      review,
      ordered: orderedOf(order),
      orderedShares: mixedSharesOf(order.lines),
      gestures: { before: wanted.live, after: gestures, moved },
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

function receivedOnOf(prepared: ReviewSupplements): string | undefined {
  return prepared.main?.receivedOn ?? prepared.extras?.receivedOn;
}

function movedSeenOf({ orderId, orderNumber, totalHtCents, totalCents }: MovableGestureOrder) {
  return { orderId, orderNumber, totalHtCents, totalCents };
}

function deliveredListOf(note: DeliveryNote): readonly DepartingQuantity[] {
  return departedOf(note.toState().lines);
}

function orderedOf(order: DeliveryNoteOrderProgress): ReadonlyMap<string, number> {
  const ordered = new Map<string, number>();
  for (const { sku, quantity } of order.lines) {
    ordered.set(sku, (ordered.get(sku) ?? 0) + quantity);
  }
  return ordered;
}

/** Ce qui nomme et découpe le bon pour la facture, comme la cible du remplacement le lit. */
function contextOf(
  order: DeliveryNoteOrderProgress,
  state: DeliveryNoteState,
  discounts: InvoicedNoteContext["discounts"],
): InvoicedNoteContext {
  return { reference: order.orderNumber, createdAt: state.plannedAt, discounts };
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
  return corrected === null ? note.toState() : ungesturedNoteOf(order, note, corrected, correction);
}

/** Le bon recomposé sur ce livré, tout au prix de la commande : aucun geste commercial. */
function ungesturedNoteOf(
  order: DeliveryNoteOrderProgress,
  note: DeliveryNote,
  departing: readonly DepartingQuantity[],
  { adjustments, regime }: JudgedCorrection,
): Pick<DeliveryNoteState, "lines" | "terms" | "plannedAt"> {
  const recomposed = departingSourceOf(order, { departing, adjustments });
  const source = isOfferRegime(regime) ? offeredDepartureOf(recomposed).source : recomposed;
  return { lines: source.lines, terms: source.terms, plannedAt: note.toState().plannedAt };
}
