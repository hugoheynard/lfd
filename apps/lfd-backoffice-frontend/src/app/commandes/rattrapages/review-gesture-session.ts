import { computed, signal, type Signal, type WritableSignal } from '@angular/core';
import type {
  DeliveredReviewMovableOrderView,
  DeliveredReviewNoteLineFiguresView,
  DeliveredReviewPreviewView,
  DeliveredReviewReasonCode,
} from '@lfd/contracts';
import type {
  DeliveredReviewDraftPayload,
  DeliveredReviewTakenOverPayload,
} from '@lfd/backoffice-contracts';

import { euros } from '../../comptabilite/invoice-dossier-format';
import type { AdjustmentReasonDraft } from './adjustment-reason-draft';
import { draftPayloadOf } from './delivered-review-draft';
import {
  bringBack,
  broughtBackSkus,
  gesturesTouched,
  leaveOnOrder,
  NO_GESTURE_CONTEXT,
  servedGesturesOf,
  type ReviewGestureContext,
} from './delivered-review-gestures';
import {
  automaticReasonText,
  departedSentence,
  gestureRefusalPlaceOf,
  inPlaceSentence,
} from './delivered-review-gesture-wording';
import {
  initialRows,
  isAltered,
  onlyGestures,
  type ExtraInput,
  type ReviewInputState,
  type ReviewRowChange,
  type ReviewRowInput,
} from './delivered-review-input';
import type { HandedOverArticle } from './handed-over-note';

type Possible = Extract<DeliveredReviewPreviewView, { kind: 'possible' }>;

/** Ce que le brouillon dit des gestes commerciaux. */
type DraftGestures = Pick<
  DeliveredReviewDraftPayload,
  'noteGestures' | 'movedGestureOrders' | 'gestures'
>;

/** Ce que la revue prête à ses gestes : sa saisie, et l'aperçu tel qu'elle le lit. */
export interface ReviewGestureHost {
  /** `b2b_accounting_adjustments_gesture:write`. */
  readonly canEdit: Signal<boolean>;
  readonly articles: Signal<readonly HandedOverArticle[]>;
  readonly rows: WritableSignal<readonly ReviewRowInput[]>;
  readonly extras: Signal<readonly ExtraInput[]>;
  /** Le motif commun, tel que la personne le saisit. */
  readonly reason: AdjustmentReasonDraft<DeliveredReviewReasonCode>;
  readonly locked: Signal<string | null>;
  /** L'aperçu de la saisie affichée ; lu paresseusement, il dépend de `state`. */
  readonly view: () => DeliveredReviewPreviewView | null;
  readonly previewError: () => string | null;
  /** Le dernier aperçu possible, gardé pendant que le suivant se calcule. */
  readonly shown: () => Possible | null;
}

/**
 * **Les gestes commerciaux de « Revoir le bon remis »**, côté dialogue : ceux
 * que le serveur sert, les commandes ramenées, ce que chaque ligne en montre.
 *
 * Sans le droit du geste, la saisie montrée porte les gestes du bon tels
 * qu'ils sont. Ceux qu'un collègue a mis au brouillon y restent, recopiés mot
 * pour mot à chaque enregistrement, et retiennent la validation
 * (`held`) : la proposition clorait le brouillon, et sa saisie avec.
 */
export class ReviewGestureSession {
  /** Les gestes servis à l'ouverture, et les commandes de geste à ramener. */
  readonly context = signal<ReviewGestureContext>(NO_GESTURE_CONTEXT);
  private readonly movedOrders = signal<readonly string[]>([]);
  private readonly drafted = signal<DraftGestures>({});

  /** Toute la saisie, gestes d'un collègue compris. */
  readonly typed = computed<ReviewInputState>(() => ({
    rows: this.host.rows(),
    extras: this.host.extras(),
    movedGestureOrders: this.movedOrders(),
    reasonCode: this.host.reason.code(),
    reason: this.host.reason.text(),
  }));
  /** La saisie montrée et envoyée : sans le droit du geste, les gestes du bon tels qu'ils sont. */
  readonly state = computed<ReviewInputState>(() => {
    const typed = this.typed();
    return this.host.canEdit()
      ? typed
      : {
          ...typed,
          movedGestureOrders: [],
          rows: typed.rows.map((row) => ({
            ...row,
            gestures: servedGesturesOf(row.sku, this.context()),
          })),
        };
  });
  readonly moved = computed(() => this.state().movedGestureOrders);

  /** Le brouillon change des gestes que cette personne n'a pas le droit d'envoyer. */
  readonly held = computed(() => {
    const { rows, movedGestureOrders } = this.typed();
    return (
      !this.host.canEdit() &&
      ((this.drafted().movedGestureOrders ?? []).length > 0 ||
        gesturesTouched(rows, this.context(), movedGestureOrders))
    );
  });

  /**
   * Le motif commun d'une revue qui ne fait que des gestes : chacun porte déjà
   * le sien, l'écran n'en demande pas d'autre. `null` : la personne le choisit.
   * Il se lit à l'envoi, et n'entre jamais dans la saisie ni dans le brouillon.
   */
  readonly automaticReason = computed<{
    readonly code: DeliveredReviewReasonCode;
    readonly text: string;
  } | null>(() => {
    const state = this.state();
    const only =
      this.host.locked() === null && onlyGestures(state, this.host.articles(), this.context());
    return only ? { code: 'other', text: automaticReasonText(state, this.context()) } : null;
  });

  /** Le refus de l'aperçu, redit près du geste qu'il vise, quand on sait lequel. */
  private readonly refusal = computed(() =>
    gestureRefusalPlaceOf(
      this.host.view(),
      this.host.articles(),
      this.context().movableGestureOrders,
    ),
  );
  readonly movedRefusal = computed(() => {
    const place = this.refusal();
    return place?.kind === 'moved' ? place : null;
  });
  /** Les commandes ramenées que « Avant » compte déjà, et ce que chacune facturait. */
  readonly movedSeen = computed(() =>
    (this.host.shown()?.seen.movedGestureOrders ?? []).map((order) => ({
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      total: euros(order.totalHtCents),
    })),
  );
  /** Les articles rendus au livré par une commande ramenée, au parti que le serveur en dit. */
  readonly broughtBack = computed<ReadonlyMap<string, { readonly delivered: number | null }>>(
    () => {
      const moved = this.moved();
      const seen = this.movedSeen().map((order) => order.orderId);
      const told = moved.every((orderId) => seen.includes(orderId));
      return new Map(
        [...broughtBackSkus(this.context(), moved)].map((sku) => [
          sku,
          { delivered: told ? (this.figuresOf(sku)?.deliveredQuantity ?? null) : null },
        ]),
      );
    },
  );

  /** Les lignes du bon, et ce que les gestes font de chacune. */
  readonly lines = computed(() =>
    this.host.articles().flatMap((article, index) => {
      const row = this.state().rows[index];
      return row === undefined ? [] : [{ article, row, index, ...this.lineOf(article, row) }];
    }),
  );

  constructor(private readonly host: ReviewGestureHost) {}

  /** Pose les commandes ramenées d'une saisie, et ce que son brouillon disait des gestes. */
  restore(moved: readonly string[], draft: DeliveredReviewDraftPayload = {}): void {
    const { noteGestures, movedGestureOrders, gestures } = draft;
    this.movedOrders.set(moved);
    this.drafted.set({
      ...(noteGestures === undefined ? {} : { noteGestures }),
      ...(movedGestureOrders === undefined ? {} : { movedGestureOrders }),
      ...(gestures === undefined ? {} : { gestures }),
    });
  }

  /** Le brouillon à ranger : sans le droit du geste, ce qu'il en disait y reste tel quel. */
  draftOf(takenOver: readonly DeliveredReviewTakenOverPayload[]): DeliveredReviewDraftPayload {
    const articles = this.host.articles();
    const payload = draftPayloadOf(this.typed(), articles, takenOver, this.context());
    if (this.host.canEdit()) {
      return payload;
    }
    const { noteGestures: _gestures, movedGestureOrders: _moved, ...rest } = payload;
    return { ...rest, ...this.drafted() };
  }

  /** Applique une modification à la ligne courante ; sans le droit du geste, celle d'un collègue garde les siens. */
  changeRow(index: number, change: ReviewRowChange): void {
    this.host.rows.update((rows) =>
      rows.map((current, at) => {
        if (at !== index) {
          return current;
        }
        const row = change(current);
        return this.host.canEdit() ? row : { ...row, gestures: current.gestures };
      }),
    );
  }

  /** « Ramener sur ce bon » : ses gestes se posent sur leurs lignes, rien n'est encore écrit. */
  bringBack(order: DeliveredReviewMovableOrderView): void {
    this.host.rows.set(bringBack(this.host.rows(), this.host.articles(), order));
    this.movedOrders.update((moved) => [...moved, order.orderId]);
  }

  leaveOnOrder(orderId: string): void {
    this.host.rows.set(leaveOnOrder(this.host.rows(), orderId));
    this.movedOrders.update((moved) => moved.filter((other) => other !== orderId));
  }

  /** Les lignes reviennent au bon ; les gestes d'un collègue, que l'envoi tait, restent. */
  resetRows(): void {
    const typed = this.host.rows();
    const initial = initialRows(this.host.articles(), this.context());
    if (this.host.canEdit()) {
      this.movedOrders.set([]);
      this.host.rows.set(initial);
      return;
    }
    this.host.rows.set(
      initial.map((row, index) => ({ ...row, gestures: typed[index]?.gestures ?? row.gestures })),
    );
  }

  private lineOf(article: HandedOverArticle, row: ReviewRowInput) {
    const broughtBack = this.broughtBack().get(article.sku) ?? null;
    const altered = broughtBack !== null || isAltered(row, article, this.context());
    const place = this.refusal();
    return {
      broughtBack,
      altered,
      departed: this.departedOf(article, row, altered),
      gestureRefusal: place?.kind === 'line' && place.sku === article.sku ? place.message : null,
    };
  }

  /**
   * La phrase qui découpe le parti. L'aperçu la sert ; avant lui, une ligne
   * intacte se lit sur l'état du bon. Un refus ou une saisie incomplète la
   * taisent : les derniers chiffres ne disent plus la saisie.
   */
  private departedOf(
    article: HandedOverArticle,
    row: ReviewRowInput,
    altered: boolean,
  ): string | null {
    const figures = this.figuresOf(article.sku);
    const settled = this.host.view()?.kind !== 'refused' && this.host.previewError() === null;
    if (figures !== undefined && settled) {
      return departedSentence(figures);
    }
    return altered ? null : inPlaceSentence(article, row.gestures);
  }

  private figuresOf(sku: string): DeliveredReviewNoteLineFiguresView | undefined {
    return this.host.shown()?.figures?.lines.find((line) => line.sku === sku);
  }
}
