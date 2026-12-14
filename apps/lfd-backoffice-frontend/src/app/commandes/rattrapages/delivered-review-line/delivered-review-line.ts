import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import type { CatalogItemView } from '@lfd/contracts';
import { FoldButtonComponent, FoldNumberInputComponent } from 'fold-ng';

import type { HandedOverArticle } from '../handed-over-note';
import {
  closeReplacement,
  correctedOf,
  isCorrected,
  openReplacement,
  setOriginalKept,
  setReplacedQuantity,
  type OwnReasonInput,
  type ReplacementInput,
  type ReviewRowInput,
} from '../delivered-review-input';
import { quantityFieldLabel } from '../delivered-adjustment-wording';
import { DeliveredReviewReplacement } from '../delivered-review-replacement/delivered-review-replacement';
import { ReviewReason } from '../review-reason/review-reason';

/**
 * **Une ligne du bon remis** dans « Revoir le bon remis » : le commandé, le
 * livré en − / + (jamais au-delà du commandé), l'écart, le motif qu'elle
 * porte quand elle est altérée, et « Remplacer » qui déplie la sous-ligne
 * dessous — « Annuler » la replie et rend la ligne.
 */
@Component({
  selector: 'app-delivered-review-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldNumberInputComponent,
    DeliveredReviewReplacement,
    ReviewReason,
  ],
  templateUrl: './delivered-review-line.html',
  styleUrl: './delivered-review-line.scss',
})
export class DeliveredReviewLine {
  readonly article = input.required<HandedOverArticle>();
  readonly row = input.required<ReviewRowInput>();
  readonly catalog = input.required<readonly CatalogItemView[] | 'failed' | null>();
  /** Verrou du prix d'origine, ou envoi en cours : la ligne se lit sans se changer. */
  readonly disabled = input(false);
  readonly rowChange = output<ReviewRowInput>();

  protected readonly orderedLabel = computed(() =>
    saleQuantityLabel(this.article().ordered, this.article().saleUnit),
  );
  protected readonly deliveredLabel = computed(() =>
    quantityFieldLabel(`Livré — ${this.article().productName}`, this.article().saleUnit),
  );
  /** Le livré ne dépasse jamais le commandé, remplacé repris compris ; un laissé reste livré. */
  protected readonly deliveredMax = computed(() => {
    const replacement = this.row().replacement;
    const taken =
      replacement === null || replacement.originalKept ? 0 : (replacement.replacedQuantity ?? 0);
    return this.article().ordered - taken;
  });
  /** « −4 » ; « — » quand le livré dit le commandé. */
  protected readonly gap = computed(() => {
    const gap = (this.row().delivered ?? 0) - this.article().ordered;
    return gap === 0 ? '—' : gap > 0 ? `+${String(gap)}` : `−${String(-gap)}`;
  });
  protected readonly corrected = computed(() => isCorrected(this.row(), this.article()));
  protected readonly replacedMax = computed(() => correctedOf(this.row()) ?? 0);

  protected setDelivered(delivered: number | null): void {
    this.rowChange.emit({ ...this.row(), delivered });
  }

  protected setReason(reason: OwnReasonInput | null): void {
    this.rowChange.emit({ ...this.row(), reason });
  }

  protected replace(): void {
    this.rowChange.emit(openReplacement(this.row()));
  }

  protected cancelReplacement(): void {
    this.rowChange.emit(closeReplacement(this.row()));
  }

  protected setReplacement(replacement: ReplacementInput): void {
    this.rowChange.emit({ ...this.row(), replacement });
  }

  protected setOriginalKept(originalKept: boolean): void {
    this.rowChange.emit(setOriginalKept(this.row(), originalKept));
  }

  protected setReplaced(quantity: number | null): void {
    this.rowChange.emit(setReplacedQuantity(this.row(), quantity));
  }
}
