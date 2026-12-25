import { Component, computed, inject, input } from '@angular/core';

import { ClientLocale } from '../../client-locale.service';
import { fill } from '../../copy/client-copy.service';
import { operationPageCopy } from '../../copy/screens/operation-page.copy';
import { screenCopy } from '../../copy/shop-copy-composer';
import { ShopGifts } from '../../shop/shop-gifts.store';

/**
 * **Le grand bandeau du cadeau de la galette** : pour combien de commandes, et
 * selon quelle règle. Les deux viennent de l'offre ; le titre, lui, est écrit pour
 * le cidre. Sans offre pour ces articles, rien ne s'affiche.
 */
@Component({
  selector: 'app-gift-band',
  templateUrl: './gift-band.html',
  styleUrl: './gift-band.scss',
})
export class GiftBand {
  private readonly gifts = inject(ShopGifts);
  private readonly locale = inject(ClientLocale);
  protected readonly c = screenCopy('operationPage', operationPageCopy);

  readonly skus = input.required<readonly string[]>();

  protected readonly shown = computed(() => {
    const offer = this.gifts.offerFor(this.skus());
    if (offer === null) {
      return null;
    }
    const words = this.c().giftBand;
    const locale = this.locale.current();
    return {
      rule: fill(offer.rule === 'per_item' ? words.perItem : words.perOrder, {
        limit: new Intl.NumberFormat(locale).format(offer.orderLimit),
      }),
    };
  });
}
