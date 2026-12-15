import { Injectable } from "@nestjs/common";

import type { DeliveryNoteOrderProgress } from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import type { PreparedSupplement } from "../../../orders/supplement/domain/ports/delivered-supplement-placing.js";
import { isOfferRegime } from "../../../orders/domain/services/settlement-regime.js";
import type { DeliveryNote, DeliveryNoteState } from "../../domain/entities/delivery-note.js";
import { DeliveredCorrectionRefusedError } from "../../domain/errors/delivered-correction-errors.js";
import { GestureOnOfferedOrderError } from "../../domain/errors/delivered-review-errors.js";
import { DeliveryNoteRepository } from "../../domain/ports/delivery-note.repository.js";
import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { departingSourceOf } from "../../domain/services/departing-source.js";
import {
  ceilingBaselineOf,
  ensureReviewInputHolds,
  reviewDepartingOf,
  takenBackOf,
  type DeliveredReviewRequest,
  type DeliveredReviewSaid,
} from "../../domain/services/delivered-review-lines.js";
import { gesturesOf } from "../../domain/services/delivered-review-gestures.js";
import { resolvedReviewOf } from "../../domain/services/delivered-review-missing.js";
import {
  deliveredReviewOutcomeOf,
  type DeliveredReviewOutcome,
} from "../../domain/services/delivered-review-outcome.js";
import { offeredDepartureOf } from "../../domain/services/offered-departure.js";
import {
  invoicedPretaxCentsOf,
  type InvoicedNoteContext,
} from "../../domain/services/substitution-invoice-target.js";
import { DeliveredCorrectionJudge, type JudgedCorrection } from "./delivered-correction-judge.js";

/**
 * Les compléments préparés : `main` porte les remplaçants (et les articles en
 * plus quand un seul suffit) ; `extras`, les articles en plus à part, quand
 * les remplaçants sont ramenés au prix d'origine (`splitsSupplements`).
 */
export interface ReviewSupplements {
  readonly main: PreparedSupplement | null;
  readonly extras: PreparedSupplement | null;
  /** Les articles des gestes commerciaux, réduits ; `null` : aucun geste. */
  readonly gesture: PreparedSupplement | null;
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
    said: DeliveredReviewSaid,
    prepared: ReviewSupplements,
  ): Promise<JudgedReview> {
    const replacementPricing = ensureReviewInputHolds(order.orderNumber, said);
    const supplement = composableOf(prepared.main);
    const extrasSupplement = composableOf(prepared.extras);
    const gestureSupplement = composableOf(prepared.gesture);
    const receivedOn = prepared.main?.receivedOn ?? prepared.extras?.receivedOn;
    const common = { reference: order.orderNumber, replacementPricing };
    const ordered = orderedOf(order);
    const touchesNote =
      said.corrections.length + takenBackOf(said.replacements).length + gesturesOf(said).length;
    if (touchesNote === 0) {
      const note = await this.handedOverNoteOf(order);
      const review = resolvedReviewOf(order, note.toState().lines, said);
      // Les remplacements laissés se jugent sur le bon ; il n'en perd rien.
      reviewDepartingOf(order, note, review);
      const state = note.toState();
      const context = contextOf(
        order,
        state,
        (await this.corrections.adjustmentsOf(order)).discounts,
      );
      const unchanged = state.terms === null ? null : invoicedPretaxCentsOf(context, state);
      const outcome = deliveredReviewOutcomeOf<DeliveryNoteOrderProgress>({
        ...common,
        billableBeforeCents: state.terms?.totalCents ?? 0,
        correction: null,
        corrected: null,
        lines: [],
        supplement,
        extrasSupplement,
        gestureSupplement: null,
        discounts: [],
      });
      return {
        correction: null,
        outcome,
        noteNumber: note.number,
        receivedOn: receivedOn ?? state.receivedOn,
        noteLines: state.lines,
        noteInvoiced: unchanged === null ? null : { beforeCents: unchanged, afterCents: unchanged },
        review,
        ordered,
      };
    }
    const note = await this.corrections.examine(order);
    const review = resolvedReviewOf(order, note.toState().lines, said);
    const { corrected, departing, lines } = reviewDepartingOf(order, note, review);
    if (corrected !== null) {
      await this.corrections.ensureNotOnGestureSupplement(order, note, corrected);
    }
    const correction = await this.corrections.judgeOn(order, note, departing ?? []);
    ensureGestureBillable(order.orderNumber, review, correction);
    const { baseline, substituted } = ceilingBaselineOf(review, corrected, departing, lines);
    const outcome = deliveredReviewOutcomeOf<DeliveryNoteOrderProgress>({
      ...common,
      billableBeforeCents: correction.outcome.billableBeforeCents,
      correction: correction.outcome,
      corrected: correctedNoteOf(order, note, baseline, correction),
      lines: substituted,
      supplement,
      extrasSupplement,
      gestureSupplement,
      discounts: correction.adjustments.discounts,
    });
    const state = note.toState();
    const context = contextOf(order, state, correction.adjustments.discounts);
    return {
      correction,
      outcome,
      noteNumber: note.number,
      receivedOn: receivedOn ?? order.receivedOn,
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
      ordered,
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

/** Rien n'est facturé à une commande offerte ou interne : un geste n'y a rien à réduire. */
function ensureGestureBillable(
  reference: string,
  review: DeliveredReviewRequest,
  correction: JudgedCorrection,
): void {
  if (gesturesOf(review).length > 0 && isOfferRegime(correction.regime)) {
    throw new GestureOnOfferedOrderError(
      reference,
      correction.regime === "in_house" ? "une commande interne" : "offerte",
    );
  }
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
  const state = note.toState();
  if (corrected === null) {
    return state;
  }
  const recomposed = departingSourceOf(order, {
    departing: corrected,
    adjustments: correction.adjustments,
    // Les gestes que le bon garde sont des deux côtés de la cible : ils s'y annulent.
    gestures: correction.gestures,
  });
  const source = isOfferRegime(correction.regime)
    ? offeredDepartureOf(recomposed).source
    : recomposed;
  return { lines: source.lines, terms: source.terms, plannedAt: state.plannedAt };
}
