import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopPurchaseOrderView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDangerZoneComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { PageGestures } from '../data/gestures';
import { shippedByItem } from '../data/order-words';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import {
  PurchasingWarehousesService,
  warehouseName,
  type WarehousesRead,
} from '../data/purchasing-warehouses.service';
import { OrderDetailsCard } from '../order-details-card/order-details-card';
import { OrderLinesCard } from '../order-lines-card/order-lines-card';
import { OrderPricesCard } from '../order-prices-card/order-prices-card';

/**
 * **Une commande fournisseur** (`documentation/folie-shop/plan-stock.md`,
 * § 4.3) : ses lignes, ses prix pour qui a le droit de la valeur, et les
 * gestes qui la font avancer — passer, solder, annuler.
 *
 * À l'ouverture : **1 appel** pour la commande, 1 pour le nom de l'entrepôt si
 * le droit du stock est là, 1 pour le reste à expédier d'une commande passée,
 * et 1 pour les prix sous leur droit.
 */
@Component({
  selector: 'app-purchase-order-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDangerZoneComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    OrderDetailsCard,
    OrderLinesCard,
    OrderPricesCard,
    RouterLink,
  ],
  templateUrl: './purchase-order-page.html',
  styleUrl: './purchase-order-page.scss',
})
export class PurchaseOrderPage {
  private readonly api = inject(PurchaseOrdersService);
  private readonly warehousesApi = inject(PurchasingWarehousesService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly gestures = new PageGestures();

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly order = signal<FolieShopPurchaseOrderView | null>(null);
  protected readonly shipped = signal<ReadonlyMap<string, number> | null>(null);
  private readonly warehouses = signal<WarehousesRead>({ state: 'failed' });

  protected readonly title = computed(() => this.order()?.reference ?? 'Commande');
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));
  protected readonly canSeeValue = computed(() =>
    this.permissions.can('folie_shop_stock_value:read'),
  );
  protected readonly open = computed(() => {
    const status = this.order()?.status;
    return status === 'draft' || status === 'placed';
  });
  protected readonly warehouse = computed(() =>
    warehouseName(this.warehouses(), this.order()?.destinationLocationId ?? ''),
  );
  protected readonly cancelMessage = computed(() =>
    this.order()?.status === 'draft'
      ? 'Rien n’est effacé : elle se retrouve parmi les commandes annulées, mais ne se reprend pas.'
      : 'Possible tant qu’aucun conteneur n’emporte une de ses pièces. Une commande annulée ne se reprend pas.',
  );
  /** Ce qui empêche de passer la commande ; `null` si rien. */
  protected readonly blocker = computed(() => {
    const lines = this.order()?.lines ?? [];
    if (lines.length === 0) {
      return 'Ajoutez au moins un article avant de la passer.';
    }
    const unpriced = lines.filter((line) => !line.priced).length;
    if (unpriced === 0) {
      return null;
    }
    const waiting = unpriced > 1 ? `${String(unpriced)} lignes attendent` : 'Une ligne attend';
    return this.permissions.can('folie_shop_stock_value:write')
      ? `${waiting} encore un prix : posez-le ci-dessus.`
      : `${waiting} encore un prix. Le poser demande le droit « Folie Shop — Valeur du stock » : prévenez une personne qui l’a.`;
  });
  private reading = 0;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  /** Relit sans vider l'écran. */
  async refresh(): Promise<void> {
    try {
      await this.read(this.id());
    } catch (error) {
      this.notify.error(error, 'La commande n’a pas pu être relue : rechargez la page.');
    }
  }

  async place(): Promise<void> {
    await this.play('Commande passée.', 'La commande n’a pas pu être passée.', () =>
      this.api.place(this.id()),
    );
  }

  async close(): Promise<void> {
    await this.play('Commande soldée.', 'La commande n’a pas pu être soldée.', () =>
      this.api.close(this.id()),
    );
  }

  async cancel(): Promise<void> {
    await this.play('Commande annulée.', 'La commande n’a pas pu être annulée.', () =>
      this.api.cancel(this.id()),
    );
  }

  private async play(
    success: string,
    fallback: string,
    gesture: () => Promise<void>,
  ): Promise<void> {
    if (await this.gestures.run(success, fallback, gesture)) {
      await this.refresh();
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    const warehouses = this.warehousesApi.read();
    try {
      await this.read(id);
      this.warehouses.set(await warehouses);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private async read(id: string): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    const order = await this.api.one(id);
    const shipped = await this.shippedOf(order);
    if (reading === this.reading) {
      this.order.set(order);
      this.shipped.set(shipped);
    }
  }

  /** L'expédié n'est pas dans la commande : il se déduit du reste, pour une commande passée seulement. */
  private async shippedOf(
    order: FolieShopPurchaseOrderView,
  ): Promise<ReadonlyMap<string, number> | null> {
    if (order.status !== 'placed') {
      return null;
    }
    try {
      return shippedByItem(order, await this.api.toShip(order.supplierId));
    } catch {
      return null;
    }
  }
}
