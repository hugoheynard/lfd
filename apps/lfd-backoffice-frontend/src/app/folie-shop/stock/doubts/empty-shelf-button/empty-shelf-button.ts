import { ChangeDetectionStrategy, Component, inject, input, linkedSignal } from '@angular/core';
import { FoldBadgeComponent, FoldButtonComponent, FoldInlineConfirmComponent } from 'fold-ng';

import { PageGestures } from '../../../purchasing/data/gestures';
import { StockDoubtsService } from '../data/stock-doubts.service';

/** Un article attendu sur une étagère d'entrepôt. */
export interface ExpectedShelf {
  /** L'entrepôt qui porte l'étagère, même quand les pièces sont au web. */
  readonly warehouseId: string;
  readonly binId: string;
  readonly binCode: string;
  readonly sku: string;
}

/**
 * **Signaler une étagère vide** (`plan-stock.md`, § 10.4) : l'article passe en
 * tête de la liste à compter. Le stock ne change pas. **1 appel** au clic.
 *
 * Posé dans une ligne cliquable, il garde son clic pour lui.
 */
@Component({
  selector: 'app-empty-shelf-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent, FoldButtonComponent, FoldInlineConfirmComponent],
  templateUrl: './empty-shelf-button.html',
  host: { '(click)': '$event.stopPropagation()' },
})
export class EmptyShelfButton {
  private readonly api = inject(StockDoubtsService);
  protected readonly gestures = new PageGestures();

  readonly shelf = input.required<ExpectedShelf>();
  protected readonly raised = linkedSignal({
    source: () => `${this.shelf().binId}/${this.shelf().sku}`,
    computation: () => false,
  });

  async raise(): Promise<void> {
    const { warehouseId, binId, sku } = this.shelf();
    const done = await this.gestures.run(
      'C’est noté : cet article passe en tête de la liste à compter.',
      'L’étagère vide n’a pas pu être signalée.',
      () => this.api.raise({ locationId: warehouseId, binId, sku }),
    );
    if (done) {
      this.raised.set(true);
    }
  }
}
