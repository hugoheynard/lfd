import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { ShopGiftView } from '@lfd/shop-contracts';

import { ClientLocale } from '../client-locale.service';
import { ClientCopyService } from '../copy/client-copy.service';
import { quotedGiftsOf } from '../shop/gift-lines';
import { operationText } from '../shop/operations';
import { ShopGifts } from '../shop/shop-gifts.store';
import { ClientCart } from './client-cart.service';
import { ShopQuote } from './shop-quote.service';

/** La ligne offerte, telle que le panier la montre. */
export interface CartGiftLine {
  readonly name: string;
  readonly quantity: number;
  readonly image: ShopGiftView['item']['image'];
  /** L'offre à renvoyer à la passation ; `null` tant que la boutique ne l'a pas lue. */
  readonly offerId: string | null;
}

/** Le cadeau vu, en champs du corps de la passation. */
export interface ExpectedGiftFields {
  readonly expectedGiftOfferId?: string;
  readonly expectedGiftQuantity?: number;
}

/**
 * **Le cadeau du panier** (`documentation/promotions/plan-cadeaux-de-commande.md`,
 * C5, C6). Qu'il existe et combien de pièces : le DEVIS du serveur, jamais un
 * calcul d'ici. Son nom et son image : l'offre annoncée, parce que le rayon ne
 * sert pas cet article.
 *
 * Il ne vit pas dans `CartStore` : il n'est ni compté avec les articles, ni
 * gardé avec le panier.
 */
@Injectable({ providedIn: 'root' })
export class CartGift {
  private readonly cart = inject(ClientCart);
  private readonly quote = inject(ShopQuote);
  private readonly gifts = inject(ShopGifts);
  private readonly t = inject(ClientCopyService).t;
  private readonly locale = inject(ClientLocale);

  private readonly quoted = computed(() =>
    this.cart.isEmpty() ? null : (quotedGiftsOf(this.cart.totals())[0] ?? null),
  );

  /** L'offre du devis : le même article offert, et un article du panier qui y donne droit. */
  private readonly offer = computed(() => {
    const line = this.quoted();
    if (line === null) {
      return null;
    }
    const wanted = new Set(this.cart.lines().map((entry) => entry.product.sku));
    return (
      this.gifts
        .offers()
        .find(
          (offer) => offer.item.sku === line.sku && offer.skus.some((sku) => wanted.has(sku)),
        ) ?? null
    );
  });

  readonly line = computed<CartGiftLine | null>(() => {
    const line = this.quoted();
    if (line === null) {
      return null;
    }
    const offer = this.offer();
    return {
      name:
        offer === null
          ? this.t().cart.giftUnnamed
          : operationText(offer.item.name, this.locale.current()),
      quantity: line.quantity,
      image: offer?.item.image ?? null,
      offerId: offer?.offerId ?? null,
    };
  });

  /**
   * **Le cadeau montré s'est épuisé à la passation** (409
   * `orders.gift_exhausted`, C6) : le panier le dit (`GiftExhaustedCallout`), et
   * rien ne se renvoie sans un second geste.
   */
  private readonly lost = signal(false);
  readonly ranOut = this.lost.asReadonly();

  /** L'article offert que la dernière relecture cherchait : une par article, pas une boucle. */
  private searched: string | null = null;

  constructor() {
    // Le devis cite un cadeau que la boutique n'a pas lu (offre ouverte depuis) :
    // les offres se relisent, une fois.
    effect(() => {
      const sku = this.quoted()?.sku ?? null;
      if (sku === null || this.offer() !== null) {
        return;
      }
      if (!this.gifts.loaded()) {
        untracked(() => {
          void this.gifts.hydrate();
        });
        return;
      }
      if (this.searched === sku) {
        return;
      }
      this.searched = sku;
      untracked(() => {
        void this.gifts.refresh();
      });
    });
  }

  /**
   * Ce que le client a vu, pour la passation. Sans offre reconnue, rien : la
   * quantité seule serait ignorée, et un cadeau disponible s'ajoute quand même.
   */
  expected(): ExpectedGiftFields {
    const line = this.line();
    return line === null || line.offerId === null
      ? {}
      : { expectedGiftOfferId: line.offerId, expectedGiftQuantity: line.quantity };
  }

  /** Une nouvelle tentative de passation : le refus d'avant est entendu. */
  attempt(): void {
    this.lost.set(false);
  }

  /**
   * Le serveur ne peut plus tenir ce cadeau : la ligne quitte le devis affiché
   * tout de suite — un devis relu qui échouerait la laisserait promettre —,
   * puis les offres et le devis se relisent.
   */
  exhausted(): void {
    this.lost.set(true);
    this.quote.dropGift();
    void this.gifts.refresh();
    this.cart.requote();
  }
}
