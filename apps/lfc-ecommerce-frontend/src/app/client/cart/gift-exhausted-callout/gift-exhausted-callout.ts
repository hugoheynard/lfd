import { Component, computed, inject } from '@angular/core';
import { FoldCalloutComponent } from 'fold-ng';

import { ClientCopyService, fill } from '../../copy/client-copy.service';
import { CartGift } from '../cart-gift.service';
import { ClientCart } from '../client-cart.service';

/**
 * **« Le cadeau vient de s'épuiser »** — la passation a refusé (409
 * `orders.gift_exhausted`, `documentation/promotions/plan-cadeaux-de-commande.md`,
 * C6) : rien n'est écrit ni débité.
 *
 * Il paraît une fois le devis relu : c'est lui qui dit s'il ne reste rien, ou
 * moins. Il n'envoie rien : le bouton de règlement, sous le message, est le
 * second geste.
 */
@Component({
  selector: 'app-gift-exhausted-callout',
  imports: [FoldCalloutComponent],
  templateUrl: './gift-exhausted-callout.html',
})
export class GiftExhaustedCallout {
  private readonly cart = inject(ClientCart);
  private readonly gift = inject(CartGift);
  private readonly t = inject(ClientCopyService).t;

  protected readonly message = computed(() => {
    if (!this.gift.ranOut() || this.cart.isEmpty() || this.cart.pricing() === 'loading') {
      return null;
    }
    const copy = this.t().cart;
    const left = this.gift.line();
    return left === null
      ? copy.giftExhausted
      : fill(copy.giftChanged, { quantity: String(left.quantity), name: left.name });
  });
}
