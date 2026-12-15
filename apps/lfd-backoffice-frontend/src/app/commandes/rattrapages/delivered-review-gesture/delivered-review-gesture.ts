import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  GESTURE_REASON_CODES,
  GESTURE_REASON_LABELS,
  ONE_OFF_GESTURE_MODES,
  type DeliveredReviewNoteLineFiguresView,
  type GestureReasonCode,
  type OneOffGestureMode,
} from '@lfd/contracts';
import {
  FoldCalloutComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldInputComponent,
  FoldLinkComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  type FoldSelectOption,
} from 'fold-ng';

import type { HandedOverArticle } from '../handed-over-note';
import {
  closeGesture,
  setGestureMode,
  setGestureQuantity,
  type GestureInput,
  type ReviewRowInput,
} from '../delivered-review-input';
import { effectLabel, pluralName, unitPriceShort } from '../delivered-review-wording';

/** Points de base par point de pourcentage : « 35 % » s'envoie 3 500. */
const BASIS_POINTS_PER_PERCENT = 100;
/** Millicentimes par centime : un prix tapé en euros, au centime, s'envoie en millicentimes. */
const MILLICENTS_PER_CENT = 1_000;
const CENTS_PER_EURO = 100;

/** « 35 » (%) → 3 500 points de base ; une saisie vidée reste `null`. */
export function basisPointsOf(percent: number | null): number | null {
  return percent === null ? null : Math.round(percent * BASIS_POINTS_PER_PERCENT);
}

export function percentOf(basisPoints: number | null): number | null {
  return basisPoints === null ? null : basisPoints / BASIS_POINTS_PER_PERCENT;
}

/** « 0,62 » (€) → 62 000 millicentimes, au centime près ; une saisie vidée reste `null`. */
export function millicentsOf(euros: number | null): number | null {
  return euros === null ? null : Math.round(euros * CENTS_PER_EURO) * MILLICENTS_PER_CENT;
}

export function eurosOf(millicents: number | null): number | null {
  return millicents === null ? null : millicents / (MILLICENTS_PER_CENT * CENTS_PER_EURO);
}

const REASON_OPTIONS: readonly FoldSelectOption<GestureReasonCode>[] = GESTURE_REASON_CODES.map(
  (code) => ({ value: code, label: GESTURE_REASON_LABELS[code] }),
);

function isMode(value: string | null): value is OneOffGestureMode {
  return ONE_OFF_GESTURE_MODES.some((mode) => mode === value);
}

/** Ce que le bloc lit le temps que la ligne le retire, une fois le geste refermé. */
const CLOSED: GestureInput = {
  quantity: null,
  mode: 'offered',
  value: null,
  reasonCode: null,
  reasonNote: '',
};

let nextId = 0;

/**
 * **Le geste commercial**, déplié sous une ligne partie
 * (`plan-geste-commercial.md`, § 4) : combien d'articles, comment — offerts,
 * un pourcentage, un prix par article —, et pourquoi. Le nombre n'a pas de
 * maximum ici : le serveur le borne à ce qui reste parti. Le prix avant et
 * après le geste, et ce qu'il retire, sont ceux de l'aperçu ; un refus (la
 * limite de prix, qui dit le geste possible) se lit tel quel.
 */
@Component({
  selector: 'app-delivered-review-gesture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldInputComponent,
    FoldLinkComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './delivered-review-gesture.html',
  styleUrl: './delivered-review-gesture.scss',
  host: { '[attr.data-review-gesture]': 'article().sku' },
})
export class DeliveredReviewGesture {
  readonly article = input.required<HandedOverArticle>();
  readonly row = input.required<ReviewRowInput>();
  readonly figures = input<DeliveredReviewNoteLineFiguresView | null>(null);
  readonly disabled = input(false);
  /** Le refus de l'aperçu qui vise un geste, redit à côté de la saisie à corriger. */
  readonly refusal = input<string | null>(null);
  readonly rowChange = output<ReviewRowInput>();

  protected readonly modeQuestionId = `drg-${String(nextId++)}-mode`;
  protected readonly reasonOptions = REASON_OPTIONS;

  protected readonly gesture = computed<GestureInput>(() => this.row().gesture ?? CLOSED);
  protected readonly quantityLabel = computed(
    () => `Nombre de ${pluralName(this.article().productName)} concernés`,
  );
  protected readonly percent = computed(() => percentOf(this.gesture().value));
  protected readonly euros = computed(() => eurosOf(this.gesture().value));
  /** « 0,95 € → 0,48 € HT l'article, sur 6 » : les prix du serveur, avant et après le geste. */
  protected readonly priceSentence = computed(() => {
    const figures = this.figures();
    const chain = figures?.chainUnitMillicents ?? null;
    const after = figures?.gestureUnitMillicents ?? null;
    if (chain === null || after === null) {
      return null;
    }
    const on = figures?.gestureQuantity ?? 0;
    return `${unitPriceShort(chain)} → ${unitPriceShort(after)} HT l’article, sur ${String(on)}`;
  });
  /** « −2,85 € » : ce que le geste retire à la facture, lu à l'aperçu. */
  protected readonly amount = computed(() => {
    const cents = this.figures()?.gestureCents;
    return cents === undefined ? null : effectLabel(cents);
  });

  protected setQuantity(quantity: number | null): void {
    this.rowChange.emit(setGestureQuantity(this.row(), quantity));
  }

  protected setMode(mode: string | null): void {
    if (isMode(mode)) {
      this.rowChange.emit(setGestureMode(this.row(), mode));
    }
  }

  protected setPercent(percent: number | null): void {
    this.setValue(basisPointsOf(percent));
  }

  protected setEuros(euros: number | null): void {
    this.setValue(millicentsOf(euros));
  }

  protected setReason(reasonCode: GestureReasonCode | null): void {
    this.patch({ reasonCode });
  }

  protected setReasonNote(reasonNote: string): void {
    this.patch({ reasonNote });
  }

  protected close(): void {
    this.rowChange.emit(closeGesture(this.row()));
  }

  private setValue(value: number | null): void {
    this.patch({ value });
  }

  private patch(change: Partial<GestureInput>): void {
    const gesture = this.row().gesture;
    if (gesture !== undefined) {
      this.rowChange.emit({ ...this.row(), gesture: { ...gesture, ...change } });
    }
  }
}
