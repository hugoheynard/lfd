import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  ADJUSTMENT_REASON_TEXT_MAX,
  DELIVERED_REVIEW_REASON_LABELS,
  type DeliveredReviewReasonCode,
} from '@lfd/contracts';
import { FoldListboxComponent, FoldLinkComponent, FoldTextareaComponent } from 'fold-ng';

import type { OwnReasonInput } from '../delivered-review-input';
import { DELIVERED_REVIEW_REASON_OPTIONS } from '../delivered-adjustment-wording';

/**
 * **Le motif d'une part altérée** du bon (`plan-revoir-le-bon-remis.md`,
 * « Le motif ») : elle dit lequel elle porte — le commun, ou le sien — et
 * « Motif propre » / « Motif commun » bascule de l'un à l'autre.
 */
@Component({
  selector: 'app-review-reason',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldLinkComponent, FoldListboxComponent, FoldTextareaComponent],
  templateUrl: './review-reason.html',
  styleUrl: './review-reason.scss',
})
export class ReviewReason {
  /** `null` : la part porte le motif commun. */
  readonly reason = input.required<OwnReasonInput | null>();
  readonly disabled = input(false);
  readonly reasonChange = output<OwnReasonInput | null>();

  protected readonly options = DELIVERED_REVIEW_REASON_OPTIONS;
  protected readonly max = ADJUSTMENT_REASON_TEXT_MAX;
  protected readonly asksText = computed(() => this.reason()?.code === 'other');
  protected readonly ownLabel = computed(() => {
    const code = this.reason()?.code ?? null;
    return code === null ? 'propre' : `propre — ${DELIVERED_REVIEW_REASON_LABELS[code]}`;
  });

  protected own(): void {
    this.reasonChange.emit({ code: null, text: '' });
  }

  protected common(): void {
    this.reasonChange.emit(null);
  }

  protected setCode(code: DeliveredReviewReasonCode): void {
    this.reasonChange.emit({ code, text: this.reason()?.text ?? '' });
  }

  protected setText(text: string): void {
    this.reasonChange.emit({ code: this.reason()?.code ?? null, text });
  }
}
