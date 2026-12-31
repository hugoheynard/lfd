import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import type { ShelfSale } from '../pro/shelf-sale';

/** Ce que la vitrine dont on prend la commande a à dire : illisible, vide, ou non vérifiée. */
@Component({
  selector: 'app-shelf-sale-notices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent],
  templateUrl: './shelf-sale-notices.html',
  styleUrl: './shelf-sale-notices.scss',
})
export class ShelfSaleNotices {
  readonly shelf = input.required<ShelfSale>();
}
