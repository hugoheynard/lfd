import { Component, computed, inject, input } from '@angular/core';
import type { ShopItemView } from '@lfd/contracts';
import { FoldPanelHostService } from 'fold-ng';

import { ClientCart } from '../../cart/client-cart.service';
import { ClientLocale } from '../../client-locale.service';
import { ClientCopyService, fill } from '../../copy/client-copy.service';
import { operationPageCopy } from '../../copy/screens/operation-page.copy';
import { screenCopy } from '../../copy/shop-copy-composer';
import { fullDayLabel } from '../../format-day';
import { OrderContextStore } from '../../order-context.store';
import { DECORATIVE_ALT, imageAlt } from '../../shop/image-alt';
import { mediaSrcset, SHEET_WIDTHS, sizedMedia } from '../../shop/media-source';
import { GALETTE_ART, operationText } from '../../shop/operations';
import { OrderDoors } from '../../shop/order-doors';
import { PieceRequest } from '../../shop/piece-request.service';
import { QuantityRail } from '../../shop/quantity-rail/quantity-rail';
import { ShopGifts } from '../../shop/shop-gifts.store';
import { objectPositionOf } from '../../shop/shelf-display';
import { shelfAmountLabel, ShopPriceBasis } from '../../shop/shop-price-basis.service';
import { BookingPickup } from '../booking-pickup/booking-pickup';
import { sizeLabels } from './size-labels';

/** L'ancre de la carte : le bouton de l'en-tête y mène. */
export const BOOKING_ANCHOR = 'reserver';

/**
 * **Réserver ses galettes en une carte** (Hugo, 2026-12-25) : combien de chaque
 * taille, puis le retrait (`BookingPickup`).
 *
 * 🔴 Elle n'a pas d'état à elle : chaque compteur EST la quantité du panier, et le
 * retrait celui de la commande. Un geste ici se lit aussitôt dans le panier, et
 * l'inverse. « Continuer » ouvre le panier ; ce qui manque au retrait se demande
 * avant (`OrderDoors`).
 */
@Component({
  selector: 'app-galette-booking',
  imports: [BookingPickup, QuantityRail],
  templateUrl: './galette-booking.html',
  styleUrl: './galette-booking.scss',
})
export class GaletteBooking {
  private readonly cart = inject(ClientCart);
  private readonly doors = inject(OrderDoors);
  private readonly order = inject(OrderContextStore);
  private readonly gifts = inject(ShopGifts);
  private readonly pieces = inject(PieceRequest);
  private readonly panels = inject(FoldPanelHostService);
  private readonly basis = inject(ShopPriceBasis);
  private readonly locale = inject(ClientLocale);
  protected readonly t = inject(ClientCopyService).t;
  protected readonly c = screenCopy('operationPage', operationPageCopy);
  protected readonly anchor = BOOKING_ANCHOR;

  readonly items = input.required<readonly ShopItemView[]>();
  /** Faux avant l'ouverture : la carte se lit, « Continuer » attend. */
  readonly open = input.required<boolean>();
  /** Les jours de retrait de l'opération ; `pickupUntil` à `null` : sans fin. */
  readonly pickupFrom = input.required<string>();
  readonly pickupUntil = input.required<string | null>();

  protected readonly sizes = computed(() => {
    const items = this.items();
    const labels = sizeLabels(items.map((item) => item.name));
    const ttc = this.basis.showsTtc();
    const shop = this.t().shop;
    return items.map((item, index) => ({
      sku: item.sku,
      name: item.name,
      label: labels[index] ?? item.name,
      quantity: this.cart.quantityOf(item.sku),
      price: `${shelfAmountLabel(item, ttc)} ${ttc ? shop.ttcSuffix : shop.htSuffix}`,
    }));
  });

  /** La photo de la première galette qui en porte une ; le dessin sans elle. */
  protected readonly photo = computed(() => {
    const image =
      this.items()
        .map((item) => item.image ?? item.thumbnail)
        .find((candidate) => candidate !== null) ?? null;
    return image === null
      ? { src: GALETTE_ART, srcset: null, alt: DECORATIVE_ALT, position: 'center', drawn: true }
      : {
          src: sizedMedia(image.url, SHEET_WIDTHS[0]),
          srcset: mediaSrcset(image.url, SHEET_WIDTHS) || null,
          alt: imageAlt(image.alt, DECORATIVE_ALT),
          position: objectPositionOf(image),
          drawn: false,
        };
  });

  /** Les galettes du panier, toutes tailles. */
  private readonly inCart = computed(() =>
    this.items()
      .map((item) => ({ item, quantity: this.cart.quantityOf(item.sku) }))
      .filter((line) => line.quantity > 0),
  );

  /** Les heures limites propres des galettes du panier ; de toutes, s'il n'en a pas. */
  protected readonly limits = computed(() => {
    const held = this.inCart().map((line) => line.item);
    return (held.length > 0 ? held : this.items()).flatMap((item) =>
      item.orderTimeLimit === undefined ? [] : [{ name: item.name, limit: item.orderTimeLimit }],
    );
  });

  /** « Continuer » attend une galette. */
  protected readonly ready = computed(() => this.open() && this.inCart().length > 0);

  /** Le panier en mots. */
  protected readonly summary = computed(() =>
    this.inCart().map((line) => `${String(line.quantity)} × ${line.item.name}`),
  );

  /** Où et quand, dès que le retrait est complet. */
  protected readonly pickup = computed(() => {
    const choice = this.order.choice();
    return choice?.mode === 'pickup'
      ? `${choice.place}, ${fullDayLabel(choice.date, this.locale.current())}, ${choice.slot}`
      : null;
  });

  protected readonly gift = computed(() => {
    const lines = this.inCart();
    const offer = this.gifts.offerFor(lines.map((line) => line.item.sku));
    if (offer === null) {
      return null;
    }
    const pieces = lines.reduce(
      (total, line) => total + (offer.skus.includes(line.item.sku) ? line.quantity : 0),
      0,
    );
    return fill(this.c().booking.gift, {
      count: String(offer.rule === 'per_item' ? pieces : 1),
      gift: operationText(offer.item.name, this.locale.current()),
    });
  });

  protected more(sku: string): void {
    this.cart.add(sku);
  }

  protected less(sku: string): void {
    this.cart.remove(sku);
  }

  protected details(sku: string): void {
    this.pieces.open(sku);
  }

  /** « 4 personnes : une galette de plus » — deux compteurs, deux noms. */
  protected named(size: string, gesture: string): string {
    return `${size} : ${gesture}`;
  }

  protected async book(): Promise<void> {
    if (!this.ready()) {
      return;
    }
    if (this.order.choice() !== null || (await this.doors.resume())) {
      const { CartDialog } = await import('../../cart/cart-dialog/cart-dialog');
      CartDialog.open(this.panels);
    }
  }
}
