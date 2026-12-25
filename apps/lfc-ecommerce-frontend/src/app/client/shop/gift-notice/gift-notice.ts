import { Component, computed, inject, input } from '@angular/core';
import { FoldCalloutComponent } from 'fold-ng';

import { ClientLocale } from '../../client-locale.service';
import { ClientCopyService, fill } from '../../copy/client-copy.service';
import { operationText } from '../operations';
import { ShopGifts } from '../shop-gifts.store';

/**
 * **« Offert pour chaque pièce : 1 × Cidre »** — l'annonce d'une offre cadeau
 * (`documentation/promotions/plan-cadeaux-de-commande.md`), dans l'encart d'une
 * opération et sur la fiche des articles qui y donnent droit. Le nombre restant
 * n'est pas servi : l'écran ne le dit pas. Sans offre, rien.
 */
@Component({
  selector: 'app-gift-notice',
  imports: [FoldCalloutComponent],
  templateUrl: './gift-notice.html',
})
export class GiftNotice {
  /** Les articles que l'écran montre : l'offre s'annonce si l'un d'eux y donne droit. */
  readonly skus = input.required<readonly string[]>();
  /** `selection` : un rayon d'opération ; `piece` : une fiche ; `line` : une fiche au poids. */
  readonly scope = input.required<'selection' | 'piece' | 'line'>();

  private readonly gifts = inject(ShopGifts);
  private readonly t = inject(ClientCopyService).t;
  private readonly locale = inject(ClientLocale);

  protected readonly message = computed(() => {
    const offer = this.gifts.offerFor(this.skus());
    if (offer === null) {
      return null;
    }
    const copy = this.t().shop;
    const scope = this.scope();
    // Au poids, la ligne compte pour un article, quels que soient ses grammes.
    const template =
      offer.rule === 'per_order' || scope === 'line'
        ? copy.giftPerOrder
        : scope === 'selection'
          ? copy.giftPerItem
          : copy.giftPerPiece;
    return fill(template, { name: operationText(offer.item.name, this.locale.current()) });
  });
}
