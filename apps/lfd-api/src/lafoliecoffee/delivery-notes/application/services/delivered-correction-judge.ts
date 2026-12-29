import type { SettlementRegime } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import type {
  DepartingQuantity,
  ShortfallDecisionSubject,
} from "../../../orders/domain/entities/shortfall-decision.js";
import { OrderFrozenAdjustmentsReader } from "../../../orders/domain/ports/order-frozen-adjustments.reader.js";
import type { FrozenOrderAdjustments } from "../../../orders/domain/ports/shortfall-decision.reader.js";
import type { DeliveryNoteOrderProgress } from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import type { DepartingGesture } from "../../../orders/domain/value-objects/departing-gesture.js";
import { QuotedOrdersReader } from "../../../orders/domain/ports/quoted-orders.reader.js";
import { ShortfallDecisionSubjectReader } from "../../../orders/domain/ports/shortfall-decision-subject.reader.js";
import { isOfferRegime } from "../../../orders/domain/services/settlement-regime.js";
import { termsRefusalOf } from "../../../orders/domain/services/shortfall-decidability.js";
import { GestureSupplementsReader } from "../../../orders/supplement/domain/ports/gesture-supplements.reader.js";
import {
  FIRST_DELIVERY_NOTE_RANK,
  type DeliveryNote,
} from "../../domain/entities/delivery-note.js";
import {
  DeliveredCorrectionRefusedError,
  type DeliveredCorrectionRefusal,
} from "../../domain/errors/delivered-correction-errors.js";
import { DeliveredCorrectionsReader } from "../../domain/ports/delivered-corrections.reader.js";
import { DeliveryNoteRepository } from "../../domain/ports/delivery-note.repository.js";
import {
  deliveredCorrectionOutcomeOf,
  deliveredQuantitiesOf,
  type DeliveredCorrectionOutcome,
} from "../../domain/services/delivered-correction-outcome.js";
import {
  ensureNotOnGestureSupplements,
  raisedOn,
} from "../../domain/services/gesture-supplement-coverage.js";
import { sharedOnNote } from "../../domain/services/offered-share.js";
import { OrderBillingCloser } from "./order-billing-closer.js";
import { OriginalPriceLock } from "./original-price-lock.js";

/** Une commande jugée corrigeable : son bon remis, le livré jugé, et l'issue. */
export interface JudgedCorrection {
  readonly order: DeliveryNoteOrderProgress;
  readonly note: DeliveryNote;
  readonly departing: readonly DepartingQuantity[];
  /** Les gestes commerciaux du bon corrigé : ceux de la correction vivante, ou ceux de la revue. */
  readonly gestures: readonly DepartingGesture[];
  readonly outcome: DeliveredCorrectionOutcome<DeliveryNoteOrderProgress>;
  /** Les règles d'argent figées de la commande, celles qui ont recomposé le bon. */
  readonly adjustments: FrozenOrderAdjustments;
  /** Le régime de la commande, relu par le juge : il dit si la correction est sans argent. */
  readonly regime: SettlementRegime;
}

/** Ce qu'une revue du bon remis dit des gestes ; absent : la correction garde ceux du bon. */
export interface CorrectionGestures {
  /** L'état des gestes après la correction, en entier, prix compris. */
  readonly gestures?: readonly DepartingGesture[];
  /** Les compléments « geste commercial » que la revue ramène sur ce bon. */
  readonly movedOrderIds?: readonly string[];
}

/**
 * Les régimes admis : au compte, et les commandes offertes ou internes, qui se
 * corrigent sans argent — leur bon reste à zéro, leur valeur offerte suit le
 * livré (`commandes-a-zero-et-offertes.md`, § 5). La carte, la
 * caisse de la boutique, l'application tierce, la facture faite ailleurs et le
 * « sans montant » restent refusés : leur argent se règle ailleurs.
 */
const ADMITTED: ReadonlySet<SettlementRegime> = new Set<SettlementRegime>([
  "account",
  "offered",
  "in_house",
]);

/** Le régime, tel que le refus le nomme (« La commande … est … »). */
const REGIME_WORDS: Readonly<Record<SettlementRegime, string>> = {
  account: "au compte",
  due: "en attente d'un paiement par carte",
  paid: "payée par carte",
  free: "sans montant",
  offered: "offerte",
  in_house: "une commande interne",
  shop_till: "à régler à la caisse de la boutique",
  shop_till_prepaid: "réglée à la caisse de la boutique",
  third_party_app: "réglée par une application tierce",
  billed_outside: "facturée hors de l'application",
};

/** La commande n'a pas pu être relue en entier : la lecture a perdu sa commande. */
export class CorrectionOrderUnreadableError extends TechnicalError {
  constructor(orderId: string) {
    super(
      "delivery_notes.correction.order_unreadable",
      `La commande ${orderId} n'a pas pu être relue en entier (son règlement ou ses règles d'argent) : rien n'a été corrigé. ` +
        "Signalez-le à l'équipe technique avec ce numéro.",
    );
  }
}

/**
 * **Le juge du livré corrigé** (`le-pointage-et-les-rattrapages.md` révisé
 * par le § 34) — une règle, deux lecteurs : l'aperçu, sans verrou, et le
 * geste, sous le verrou de la commande. Il refuse, dans l'ordre : une commande
 * pas remise, un reliquat, un bon remis absent, un jour de réception qui ne
 * serait pas celui du bon, un régime qui règle son argent ailleurs (carte,
 * caisse, sans montant), une décision de départ, des termes qui ne se recomposent pas, un devis de période en
 * attente, un engagement, un bon dont la base est figée par un remplacement
 * au prix d'origine (`OriginalPriceLock`) ; puis la saisie, un article
 * remonté qu'un complément « geste commercial » porte déjà, et l'issue.
 *
 * **Une correction garde les gestes commerciaux du bon** : ils se relisent sur
 * la correction vivante, et le bon se recompose avec eux. Seule la revue du bon
 * remis dit les siens ({@link CorrectionGestures}). Un livré ramené sous leur
 * somme est refusé.
 *
 * @throws {DeliveredCorrectionRefusedError} @throws {DeliveredInputInvalidError}
 * @throws {DeliveredCorrectionUnchangedError} @throws {OriginalPriceLockedError}
 * @throws {DeliveredOnGestureSupplementError} @throws {DeliveredBelowGesturesError}
 */
@Injectable()
export class DeliveredCorrectionJudge {
  constructor(
    private readonly notes: DeliveryNoteRepository,
    private readonly subjects: ShortfallDecisionSubjectReader,
    private readonly quotes: QuotedOrdersReader,
    private readonly billing: OrderBillingCloser,
    private readonly adjustments: OrderFrozenAdjustmentsReader,
    private readonly priceLock: OriginalPriceLock,
    private readonly corrections: DeliveredCorrectionsReader,
    private readonly gestureSupplements: GestureSupplementsReader,
  ) {}

  async judge(
    order: DeliveryNoteOrderProgress,
    departing: readonly DepartingQuantity[],
  ): Promise<JudgedCorrection> {
    const note = await this.examine(order);
    // Saisi par article : le partage payé / offert part de celui du bon remis.
    return this.judgeOn(order, note, sharedOnNote(order.lines, note.toState().lines, departing));
  }

  /**
   * La commande seule, avant toute saisie : remise, en un envoi, avec son bon
   * remis, au compte (ou offerte, ou interne), ni décidée, ni engagée… Rend le bon remis — sur lequel
   * le remplacement d'un article (P7b) dérive le livré.
   *
   * @throws {DeliveredCorrectionRefusedError}
   * @throws {OriginalPriceLockedError} la base du bon est figée.
   */
  async examine(order: DeliveryNoteOrderProgress): Promise<DeliveryNote> {
    const note = await this.handedOverNoteOf(order);
    await this.ensureCorrectable(order);
    await this.priceLock.ensureOpen(order.orderId);
    return note;
  }

  /**
   * La saisie jugée contre la commande, et l'issue, sur le bon que
   * {@link examine} a rendu.
   *
   * @throws {DeliveredInputInvalidError} @throws {DeliveredCorrectionUnchangedError}
   * @throws {DeliveredCorrectionRefusedError} rien ne serait parti.
   * @throws {DeliveredOnGestureSupplementError} un article remonté, déjà sur un complément de geste.
   * @throws {DeliveredBelowGesturesError} un livré sous les gestes que le bon porte.
   */
  async judgeOn(
    order: DeliveryNoteOrderProgress,
    note: DeliveryNote,
    departing: readonly DepartingQuantity[],
    said: CorrectionGestures = {},
  ): Promise<JudgedCorrection> {
    const quantities = deliveredQuantitiesOf(order, departing);
    await this.ensureNotOnGestureSupplement(order, note, quantities, said.movedOrderIds);
    const gestures = said.gestures ?? (await this.liveGesturesOf(order.orderId));
    const adjustments = await this.adjustmentsOf(order);
    const regime = await this.regimeOf(order);
    const outcome = deliveredCorrectionOutcomeOf(
      order,
      note,
      { departing: quantities, adjustments, gestures },
      isOfferRegime(regime),
    );
    return { order, note, departing: quantities, gestures, outcome, adjustments, regime };
  }

  /**
   * Un livré remonté ne reprend pas des articles qu'un complément « geste
   * commercial » facture déjà. La revue l'appelle aussi sur son livré d'AVANT
   * les remplacements : des articles « manquants » à remplacer peuvent être
   * ceux du geste. Les compléments ne se lisent que si un article remonte ;
   * ceux que la revue ramène (`movedOrderIds`) rendent les leurs.
   *
   * @throws {DeliveredOnGestureSupplementError}
   */
  async ensureNotOnGestureSupplement(
    order: DeliveryNoteOrderProgress,
    note: DeliveryNote,
    delivered: readonly DepartingQuantity[],
    movedOrderIds: readonly string[] = [],
  ): Promise<void> {
    const raised = raisedOn(note, delivered);
    if (raised.length > 0) {
      const supplements = await this.gestureSupplements.onOrigins([order.orderId]);
      ensureNotOnGestureSupplements(
        order,
        raised,
        supplements.filter((one) => !movedOrderIds.includes(one.supplementOrderId)),
      );
    }
  }

  /** Le régime de la commande : offerte ou interne, elle se corrige sans argent. */
  async regimeOf(order: DeliveryNoteOrderProgress): Promise<SettlementRegime> {
    return (await this.subjectOf(order)).settlementRegime;
  }

  /** Les gestes de la correction vivante ; vide sans correction, ou sans geste. */
  async liveGesturesOf(orderId: string): Promise<readonly DepartingGesture[]> {
    const live = await this.corrections.liveDepartingFor([orderId]);
    return live.get(orderId)?.gestures ?? [];
  }

  /**
   * Les règles d'argent figées de la commande — ses remises de panier, que la
   * facture lit avec le bon.
   *
   * @throws {CorrectionOrderUnreadableError} la commande ne se relit pas.
   */
  async adjustmentsOf(order: DeliveryNoteOrderProgress): Promise<FrozenOrderAdjustments> {
    const adjustments = (await this.adjustments.adjustmentsFor([order.orderId])).get(order.orderId);
    if (adjustments === undefined) {
      throw new CorrectionOrderUnreadableError(order.orderId);
    }
    return adjustments;
  }

  /** Remise, en un seul envoi, et son bon remis porte le jour de réception de la commande. */
  private async handedOverNoteOf(order: DeliveryNoteOrderProgress): Promise<DeliveryNote> {
    if (order.status === "partially_handed_over") {
      this.refuse(order, { kind: "remainder" });
    }
    if (order.status !== "fulfilled") {
      this.refuse(order, { kind: "not_handed_over" });
    }
    const live = (await this.notes.loadForOrders([order.orderId])).filter((one) => one.isLive);
    if (live.some((one) => one.rank > FIRST_DELIVERY_NOTE_RANK)) {
      this.refuse(order, { kind: "remainder" });
    }
    const note = live.find((one) => one.status === "handed_over");
    if (note === undefined) {
      return this.refuse(order, { kind: "no_handed_over_note" });
    }
    const noteDay = note.toState().receivedOn;
    if (noteDay !== order.receivedOn) {
      this.refuse(order, {
        kind: "received_on_mismatch",
        order: order.receivedOn ?? "aucun",
        note: noteDay ?? "aucun",
      });
    }
    return note;
  }

  /** Le règlement, les termes, le devis, l'engagement. */
  private async ensureCorrectable(order: DeliveryNoteOrderProgress): Promise<void> {
    const subject = await this.subjectOf(order);
    if (!ADMITTED.has(subject.settlementRegime)) {
      this.refuse(order, {
        kind: "regime_refused",
        regime: REGIME_WORDS[subject.settlementRegime],
      });
    }
    if (subject.decided) {
      this.refuse(order, { kind: "departure_decided" });
    }
    const terms = termsRefusalOf(subject);
    if (terms !== null) {
      this.refuse(order, { kind: terms === "voucher" ? "voucher" : "terms_too_old" });
    }
    const quote = await this.quotes.awaitingQuoteOf(order.orderId);
    if (quote !== null) {
      this.refuse(order, { kind: "quoted", quoteNumber: quote.quoteNumber });
    }
    if (await this.billing.isEngaged(order.orderId)) {
      this.refuse(order, { kind: "engaged" });
    }
  }

  /**
   * Le sujet de la commande, relu à chaque temps du juge : sous le verrou du
   * geste, c'est la même lecture, et le régime qui décide de l'offre est
   * celui qui a été admis.
   */
  private async subjectOf(order: DeliveryNoteOrderProgress): Promise<ShortfallDecisionSubject> {
    const subject = await this.subjects.subjectOf(order.orderId, FIRST_DELIVERY_NOTE_RANK);
    if (subject === null) {
      throw new CorrectionOrderUnreadableError(order.orderId);
    }
    return subject;
  }

  private refuse(order: DeliveryNoteOrderProgress, refusal: DeliveredCorrectionRefusal): never {
    throw new DeliveredCorrectionRefusedError(order.orderNumber, refusal);
  }
}
