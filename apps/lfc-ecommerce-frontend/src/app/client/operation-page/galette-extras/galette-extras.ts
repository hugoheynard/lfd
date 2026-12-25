import { Component, computed, inject, input } from '@angular/core';
import type { ShopItemView } from '@lfd/contracts';

import { ClientCart } from '../../cart/client-cart.service';
import { ClientCopyService } from '../../copy/client-copy.service';
import { operationPageCopy } from '../../copy/screens/operation-page.copy';
import { screenCopy } from '../../copy/shop-copy-composer';
import { mediaSrcset, SHEET_WIDTHS, sizedMedia } from '../../shop/media-source';
import { CIDER_ART } from '../../shop/operations';
import { PieceRequest } from '../../shop/piece-request.service';
import { QuantityRail } from '../../shop/quantity-rail/quantity-rail';
import { objectPositionOf } from '../../shop/shelf-display';
import { shelfAmountLabel, ShopPriceBasis } from '../../shop/shop-price-basis.service';

/**
 * **« Plus de cidre »** (Hugo, 2026-12-25) : ce que l'opération vend à côté de
 * ses galettes, une carte par article. La quantité est celle du panier, comme
 * dans la carte de réservation : rien n'est gardé ici.
 */
@Component({
  selector: 'app-galette-extras',
  imports: [QuantityRail],
  templateUrl: './galette-extras.html',
  styleUrl: './galette-extras.scss',
})
export class GaletteExtras {
  private readonly cart = inject(ClientCart);
  private readonly pieces = inject(PieceRequest);
  private readonly basis = inject(ShopPriceBasis);
  private readonly t = inject(ClientCopyService).t;
  protected readonly c = screenCopy('operationPage', operationPageCopy);

  readonly items = input.required<readonly ShopItemView[]>();
  /** Faux avant l'ouverture : les cartes se lisent, sans bouton. */
  readonly open = input.required<boolean>();

  protected readonly cards = computed(() => {
    const ttc = this.basis.showsTtc();
    const shop = this.t().shop;
    return this.items().map((item) => {
      const image = item.image ?? item.thumbnail;
      return {
        sku: item.sku,
        name: item.name,
        note: item.note,
        price: `${shelfAmountLabel(item, ttc)} ${ttc ? shop.ttcSuffix : shop.htSuffix}`,
        quantity: this.cart.quantityOf(item.sku),
        src: image === null ? CIDER_ART : sizedMedia(image.url, SHEET_WIDTHS[0]),
        srcset: image === null ? null : mediaSrcset(image.url, SHEET_WIDTHS) || null,
        position: image === null ? 'center' : objectPositionOf(image),
      };
    });
  });

  protected add(sku: string): void {
    this.cart.add(sku);
  }

  protected remove(sku: string): void {
    this.cart.remove(sku);
  }

  protected details(sku: string): void {
    this.pieces.open(sku);
  }
}
