import { computed, effect, inject, signal, type Signal, untracked } from '@angular/core';
import type { CatalogItemView } from '@lfd/contracts';
import type { ShelfDeliverySourcePoint } from '@lfd/backoffice-contracts';

import { ResupplyReceiptsService } from '../../../comptoir/reassort-boutique-page/resupply-receipts.service';
import { AdminOrdersService } from '../../orders.service';
import { boundedRead, SHELF_READ_TIMEOUT_MS } from '../bounded-read';
import type { CartStore } from '../cart.store';
import type { DraftStore } from '../draft.store';
import {
  immediateCatalogueOf,
  isoDayOf,
  type OrderEntryKind,
  shelfShortageOf,
  shelfStockBySku,
} from '../immediate-pickup';

/** Ce qu'une vente sur stock lit de la saisie. */
export interface ShelfSaleInputs {
  readonly entryKind: Signal<OrderEntryKind>;
  readonly counterPlaceId: Signal<string | null>;
  readonly catalogue: Signal<readonly CatalogItemView[]>;
  readonly draft: DraftStore;
  readonly cart: CartStore;
}

/**
 * **La vente prise sur une vitrine** : laquelle, ce qu'il y reste aujourd'hui, et ce que
 * la saisie en propose.
 *
 * Un stock illisible ne retient jamais la validation : le serveur le juge sous verrou
 * (`orders.shelf.stock_short`), et l'écran propose de le relire. À créer dans un contexte
 * d'injection.
 */
export class ShelfSale {
  private readonly orders = inject(AdminOrdersService);
  private readonly receipts = inject(ResupplyReceiptsService);

  constructor(private readonly inputs: ShelfSaleInputs) {}

  /** Le reste du jour, par SKU (grammes au poids) ; `null` tant qu'il n'est pas lu. */
  readonly left = signal<ReadonlyMap<string, number> | null>(null);
  readonly failed = signal(false);
  /**
   * Le point vend sans vérifier le stock reçu (Réglages › Comptoir) : tout le catalogue
   * reste, et le panier n'est plus borné (Hugo, 2026-12-13).
   */
  readonly withoutStock = signal(false);

  /**
   * Le départ des tournées, dont la livraison sur stock prend la vitrine — `undefined`
   * tant qu'il n'est pas lu, `null` quand aucun point ne fait départ.
   */
  private readonly departure = signal<ShelfDeliverySourcePoint | null | undefined>(undefined);
  private readonly departureFailed = signal(false);
  private departureAsked = false;

  /** La « Commande sur stock » en livraison : la vitrine est celle du départ. */
  private readonly delivered = computed(
    () => this.inputs.entryKind() === 'shelf' && this.inputs.draft.method() === 'delivery',
  );
  readonly departureUnread = computed(() => this.delivered() && this.departureFailed());

  /** Le nom du départ, relayé à l'acheminement — `null` s'il n'est pas connu. */
  readonly sourceLabel = computed<string | null>(() => this.departure()?.label || null);

  /**
   * **Le point dont on prend la vitrine** — celui du comptoir au retrait immédiat, celui
   * choisi en retrait sur stock, le départ des tournées en livraison ; `null` pour une
   * commande programmée.
   */
  readonly placeId = computed<string | null>(() => {
    switch (this.inputs.entryKind()) {
      case 'immediate':
        return this.inputs.counterPlaceId();
      case 'shelf':
        return this.delivered()
          ? (this.departure()?.pickupAddressId ?? null)
          : (this.inputs.draft.fulfillment()?.pickupAddressId ?? null);
      case 'scheduled':
        return null;
    }
  });

  /** Le stock de la vitrine choisie n'a pas pu être lu. */
  readonly unread = computed(() => this.placeId() !== null && this.failed());
  /** Le reste à montrer sur les articles ; `null` hors d'une vitrine. */
  readonly shownLeft = computed(() => (this.placeId() === null ? null : this.left()));

  /** Pris sur la vitrine, le catalogue se réduit à ce qui reste — quand on le sait. */
  readonly catalogue = computed<readonly CatalogItemView[]>(() =>
    this.placeId() === null
      ? this.inputs.catalogue()
      : immediateCatalogueOf(
          this.inputs.catalogue(),
          this.left(),
          this.withoutStock() || this.failed(),
        ),
  );

  /** Ce qui empêche de prendre sur la vitrine — `null` quand tout tient, ou qu'on ne sait pas. */
  readonly issue = computed<string | null>(() => {
    if (this.delivered()) {
      if (this.departureFailed()) {
        return null;
      }
      const departure = this.departure();
      if (departure === undefined) {
        return 'Lecture du point de départ des tournées…';
      }
      if (departure === null) {
        return 'Aucun point ne fait départ des tournées : la livraison sur stock n’a pas de vitrine. Réglez-le dans Livraison › Point de départ.';
      }
    }
    if (this.failed()) {
      return null;
    }
    const left = this.left();
    if (left === null) {
      return 'Lecture du stock de la vitrine…';
    }
    return this.withoutStock() ? null : shelfShortageOf(this.inputs.cart.lines(), left);
  });

  /** Lit le départ à la première livraison sur stock, et le stock à chaque changement de point. */
  follow(): void {
    effect(() => {
      if (this.delivered() && !this.departureAsked) {
        this.departureAsked = true;
        untracked(() => void this.readDeparture());
      }
    });
    effect(() => {
      const placeId = this.placeId();
      if (placeId !== null) {
        untracked(() => void this.read(placeId));
      }
    });
  }

  /** « Relire le stock ». */
  retry(): void {
    const placeId = this.placeId();
    if (placeId !== null) {
      void this.read(placeId);
    }
  }

  private async read(placeId: string): Promise<void> {
    this.left.set(null);
    this.failed.set(false);
    this.withoutStock.set(false);
    try {
      // Le comptoir lit ses reçus, le commercial le reste sous le droit de la saisie :
      // les deux portent « vendre sans le stock reçu » du point.
      const reading =
        this.inputs.entryKind() === 'immediate'
          ? this.receipts.read(placeId, isoDayOf(new Date()))
          : this.orders.shelfStock(placeId);
      const shelf = await boundedRead(reading, SHELF_READ_TIMEOUT_MS);
      if (placeId === this.placeId()) {
        this.withoutStock.set(shelf.immediateWithoutStock);
        this.left.set(shelfStockBySku(shelf.stock, this.inputs.catalogue()));
      }
    } catch {
      // Un point quitté entre-temps ne dit rien du point affiché.
      if (placeId === this.placeId()) {
        this.failed.set(true);
      }
    }
  }

  private async readDeparture(): Promise<void> {
    try {
      this.departure.set((await this.orders.shelfDeliverySource()).point);
    } catch {
      this.departureFailed.set(true);
    }
  }
}
