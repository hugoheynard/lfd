import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type {
  CatalogItemView,
  DeliveredReviewNoteLineFiguresView,
  DeliveredReviewReasonCode,
} from '@lfd/contracts';
import {
  FoldButtonIconComponent,
  FoldInputComponent,
  FoldLinkComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import type { HandedOverArticle } from '../handed-over-note';
import {
  DEFAULT_OWN_REASON,
  isAltered,
  isTakenBack,
  openGesture,
  openReplacement,
  setDelivered,
  type ReviewRowInput,
} from '../delivered-review-input';
import { unitPriceLabel } from '../delivered-adjustment-wording';
import {
  amountTone,
  DELIVERED_REVIEW_REASON_GROUPED_OPTIONS,
  effectLabel,
  replacedCount,
} from '../delivered-review-wording';
import { DeliveredReviewGesture } from '../delivered-review-gesture/delivered-review-gesture';
import { DeliveredReviewReplacement } from '../delivered-review-replacement/delivered-review-replacement';

/**
 * **Une ligne commandée** de « Revoir le bon remis » (SPEC § 4, « Ligne
 * commandée ») : l'article et son prix, le commandé, le parti en − / +
 * (de 0 au commandé), l'effet HT signé lu à l'aperçu serveur, et l'icône
 * « remplacé » qui déplie le bloc dessous ; avec le droit du geste, l'icône
 * « Geste commercial » déplie le sien. Modifiée, elle offre un motif
 * propre sur une seule ligne de texte. « Parti » reste modifiable, remplacée
 * ou non ; reprise, la ligne dit dessous combien sont remplacés — le compte
 * du serveur, jamais une soustraction de l'écran.
 */
@Component({
  selector: 'app-delivered-review-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DeliveredReviewGesture,
    DeliveredReviewReplacement,
    FoldButtonIconComponent,
    FoldInputComponent,
    FoldLinkComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './delivered-review-line.html',
  styleUrl: './delivered-review-line.scss',
  host: {
    '[attr.data-review-line]': 'article().sku',
    '[class.drl-host--flash]': 'highlighted()',
  },
})
export class DeliveredReviewLine {
  readonly article = input.required<HandedOverArticle>();
  readonly row = input.required<ReviewRowInput>();
  readonly catalog = input.required<readonly CatalogItemView[] | 'failed' | null>();
  /** Ce que l'aperçu serveur dit de la ligne ; `null` : pas encore d'aperçu. */
  readonly figures = input<DeliveredReviewNoteLineFiguresView | null>(null);
  /** Verrou du prix d'origine, ou envoi en cours. */
  readonly disabled = input(false);
  /** La recherche vient de mener ici : la ligne se surligne un instant. */
  readonly highlighted = input(false);
  /** Le refus de l'aperçu, que le bloc de remplacement redit quand rien ne manque. */
  readonly refusal = input<string | null>(null);
  /** Le refus de l'aperçu qui vise un geste commercial, redit dans son bloc. */
  readonly gestureRefusal = input<string | null>(null);
  /** `b2b_accounting_adjustments_gesture:write` : l'action « Geste commercial » se montre. */
  readonly canGesture = input(false);
  readonly rowChange = output<ReviewRowInput>();

  protected readonly reasonOptions = DELIVERED_REVIEW_REASON_GROUPED_OPTIONS;
  protected readonly changed = computed(() => isAltered(this.row(), this.article()));
  protected readonly quantityChanged = computed(
    () => this.row().delivered !== this.article().handedOver,
  );
  protected readonly takenBack = computed(() => isTakenBack(this.row()));
  /** « 9 remplacés » : le compte du serveur ; « — » sans aperçu. */
  protected readonly replacedLabel = computed(() => {
    const replaced = this.figures()?.replacedQuantity;
    return replaced === undefined ? '—' : replacedCount(replaced);
  });
  /** « 0,34 € HT pièce », lu à l'aperçu ; vide tant qu'aucun aperçu ne l'a servi. */
  protected readonly unitLabel = computed(() => {
    const figures = this.figures();
    if (figures === null) {
      return '';
    }
    const label = unitPriceLabel(figures.unitPriceMillicents, figures.saleUnit);
    return figures.saleUnit === 'weight' ? label : `${label} pièce`;
  });
  protected readonly effectCents = computed(() => this.figures()?.effectCents ?? 0);
  protected readonly effect = computed(() => effectLabel(this.effectCents()));
  protected readonly tone = computed(() => amountTone(this.effectCents()));
  protected readonly stepperLabel = computed(() => `Parti, ${this.article().productName}`);

  protected setDelivered(delivered: number | null): void {
    this.rowChange.emit(setDelivered(this.row(), this.article(), delivered));
  }

  protected replace(): void {
    const catalog = this.catalog();
    const first = Array.isArray(catalog) ? (catalog[0] ?? null) : null;
    this.rowChange.emit(openReplacement(this.row(), first));
  }

  protected openGesture(): void {
    this.rowChange.emit(openGesture(this.row()));
  }

  protected ownReason(code: DeliveredReviewReasonCode | null): void {
    this.rowChange.emit({
      ...this.row(),
      reason: code === null ? null : { code, text: this.row().reason?.text ?? '' },
    });
  }

  protected ownReasonText(text: string): void {
    const reason = this.row().reason;
    if (reason !== null) {
      this.rowChange.emit({ ...this.row(), reason: { ...reason, text } });
    }
  }

  protected openOwnReason(): void {
    this.ownReason(DEFAULT_OWN_REASON);
  }
}
