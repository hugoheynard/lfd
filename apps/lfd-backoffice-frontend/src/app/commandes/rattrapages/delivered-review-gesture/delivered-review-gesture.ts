import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  GESTURE_REASON_CODES,
  GESTURE_REASON_LABELS,
  ONE_OFF_GESTURE_MODES,
  type DeliveredReviewNoteGestureFiguresView,
  type GestureReasonCode,
  type OneOffGestureMode,
} from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  type FoldSelectOption,
} from 'fold-ng';

import type { HandedOverArticle } from '../handed-over-note';
import {
  withGestureMode,
  type GestureChange,
  type GestureInput,
  type GestureValues,
} from '../delivered-review-gestures';
import {
  basisPointsOf,
  eurosOf,
  millicentsOf,
  percentOf,
} from '../delivered-review-gesture-wording';
import { pluralName, unitPriceShort } from '../delivered-review-wording';

const REASON_OPTIONS: readonly FoldSelectOption<GestureReasonCode>[] = GESTURE_REASON_CODES.map(
  (code) => ({ value: code, label: GESTURE_REASON_LABELS[code] }),
);

function isMode(value: string | null): value is OneOffGestureMode {
  return ONE_OFF_GESTURE_MODES.some((mode) => mode === value);
}

let nextId = 0;

/**
 * **La saisie d'UN geste commercial**, ouverte sous sa ligne : combien
 * d'articles, comment — offerts, un pourcentage, un prix par article —, et
 * pourquoi. Le nombre n'a pas de maximum ici : le serveur le borne à ce qui
 * est parti. Le prix avant et après le geste est celui de l'aperçu.
 */
@Component({
  selector: 'app-delivered-review-gesture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './delivered-review-gesture.html',
  styleUrl: './delivered-review-gesture.scss',
})
export class DeliveredReviewGesture {
  readonly article = input.required<HandedOverArticle>();
  readonly gesture = input.required<GestureInput>();
  /** Ce que l'aperçu chiffre de CE geste ; `null` : pas encore chiffré. */
  readonly figures = input<DeliveredReviewNoteGestureFiguresView | null>(null);
  readonly disabled = input(false);
  readonly gestureChange = output<GestureChange>();
  readonly remove = output<void>();
  readonly done = output<void>();

  protected readonly modeQuestionId = `drg-${String(nextId++)}-mode`;
  protected readonly reasonOptions = REASON_OPTIONS;

  protected readonly byWeight = computed(() => this.article().saleUnit === 'weight');
  protected readonly quantityLabel = computed(() =>
    this.byWeight()
      ? 'Quantité, en grammes'
      : `Nombre de ${pluralName(this.article().productName)}`,
  );
  protected readonly priceLabel = computed(() =>
    this.byWeight() ? 'Prix au kilo (€ HT)' : 'Prix par article (€ HT)',
  );
  protected readonly percent = computed(() => percentOf(this.gesture().value));
  protected readonly euros = computed(() => eurosOf(this.gesture().value));
  /** « 0,95 € → 0,48 € HT pièce » : les prix du serveur, avant et après le geste. */
  protected readonly priceSentence = computed(() => {
    const figures = this.figures();
    if (figures === null) {
      return null;
    }
    const per = this.byWeight() ? 'le kg' : 'pièce';
    return `${unitPriceShort(figures.chainUnitMillicents)} → ${unitPriceShort(figures.unitPriceMillicents)} HT ${per}`;
  });

  protected setQuantity(quantity: number | null): void {
    this.patch({ quantity: quantity === null ? null : Math.max(quantity, 1) });
  }

  protected setMode(mode: string | null): void {
    if (isMode(mode)) {
      this.gestureChange.emit((gesture) => withGestureMode(gesture, mode));
    }
  }

  protected setPercent(percent: number | null): void {
    this.patch({ value: basisPointsOf(percent) });
  }

  protected setEuros(price: number | null): void {
    this.patch({ value: millicentsOf(price) });
  }

  protected patch(change: Partial<GestureValues>): void {
    this.gestureChange.emit((gesture) => ({ ...gesture, ...change }));
  }
}
