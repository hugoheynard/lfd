import { Component, computed, inject, input } from '@angular/core';
import { FoldIconComponent } from 'fold-ng';

import { ClientCopyService } from '../../copy/client-copy.service';
import { mediaSrcset, sizedMedia, TILE_WIDTHS } from '../../shop/media-source';
import { objectPositionOf } from '../../shop/shelf-display';
import type { CartGiftLine as CartGiftView } from '../cart-gift.service';

/**
 * **La ligne offerte du panier** : l'article, combien, « Offert ». Elle se lit,
 * elle ne se règle pas — ni quantité ni corbeille : le serveur la calcule sur
 * les articles du panier
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C5).
 *
 * Un `<li>` pour la même raison que `CartProductLine` : la liste est un `<ul>`.
 */
@Component({
  selector: 'li[app-cart-gift-line]',
  imports: [FoldIconComponent],
  templateUrl: './cart-gift-line.html',
  styleUrl: './cart-gift-line.scss',
})
export class CartGiftLine {
  readonly gift = input.required<CartGiftView>();

  protected readonly t = inject(ClientCopyService).t;

  /** Décorative : le nom est écrit à côté. */
  protected readonly picture = computed(() => {
    const image = this.gift().image;
    return image === null
      ? null
      : {
          src: sizedMedia(image.url, TILE_WIDTHS[0]),
          srcset: mediaSrcset(image.url, TILE_WIDTHS),
          position: objectPositionOf(image),
        };
  });
}
