import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { DeliveredReviewMovableOrderView } from '@lfd/contracts';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import { euros } from '../../../comptabilite/invoice-dossier-format';
import { movableOrderSentence } from '../delivered-review-gesture-wording';
import type { HandedOverArticle } from '../handed-over-note';

/**
 * **Les gestes commerciaux restés sur une commande à part**
 * (`plan-geste-sur-le-bon.md`, § 4.2) : chacune dit ses articles et offre de
 * les ramener sur ce bon — un acte nommé, jamais un effet de bord, et qui se
 * défait tant que rien n'est validé. Celle que le serveur refuse dit pourquoi,
 * sans bouton.
 */
@Component({
  selector: 'app-delivered-review-movable',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent],
  templateUrl: './delivered-review-movable.html',
  styleUrl: './delivered-review-movable.scss',
})
export class DeliveredReviewMovable {
  readonly orders = input.required<readonly DeliveredReviewMovableOrderView[]>();
  readonly articles = input.required<readonly HandedOverArticle[]>();
  /** Les commandes déjà ramenées dans la saisie. */
  readonly moved = input.required<readonly string[]>();
  readonly canEdit = input(false);
  readonly disabled = input(false);
  /** Le refus de l'aperçu qui vise l'une d'elles. */
  readonly refusal = input<{ readonly orderId: string; readonly message: string } | null>(null);
  readonly bringBack = output<DeliveredReviewMovableOrderView>();
  readonly leave = output<string>();

  protected readonly entries = computed(() =>
    this.orders().map((order) => {
      const refusal = this.refusal();
      return {
        order,
        sentence: movableOrderSentence(order, this.articles()),
        total: `${euros(order.totalHtCents)} HT`,
        moved: this.moved().includes(order.orderId),
        refusal: order.refusal ?? (refusal?.orderId === order.orderId ? refusal.message : null),
      };
    }),
  );
}
