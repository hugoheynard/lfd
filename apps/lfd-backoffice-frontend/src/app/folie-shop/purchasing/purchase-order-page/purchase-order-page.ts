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
import { PageGestures, PanelGesture } from '../data/gestures';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import {
  PurchasingReferencesService,
  warehouseName,
  type WarehousesRead,
} from '../data/purchasing-references.service';
import { OrderDetailsCard } from '../order-details-card/order-details-card';
import { OrderLinesCard } from '../order-lines-card/order-lines-card';
import { OrderPricesCard } from '../order-prices-card/order-prices-card';
import { OrderBudgetCard } from '../planning/order-budget-card/order-budget-card';
import { OrderSeasonCard } from '../planning/order-season-card/order-season-card';

/**
 * **Une commande fournisseur** (`documentation/folie-shop/plan-stock.md`,
 * § 4.3) : ses lignes, ses prix pour qui a le droit de la valeur, et les
 * gestes qui la font avancer — passer, solder, annuler.
 *
 * À l'ouverture : **1 appel** pour la commande, 1 pour le nom de l'entrepôt,
 * 1 pour les saisons sur un brouillon modifiable ; sous le droit de la valeur,
 * 1 pour les prix, et 1 pour le budget si elle sert une saison.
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
    OrderBudgetCard,
    OrderDetailsCard,
    OrderLinesCard,
    OrderPricesCard,
    OrderSeasonCard,
    RouterLink,
  ],
  templateUrl: './purchase-order-page.html',
  styleUrl: './purchase-order-page.scss',
})
export class PurchaseOrderPage {
  private readonly api = inject(PurchaseOrdersService);
  private readonly references = inject(PurchasingReferencesService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly gestures = new PageGestures();
  /** Passer : le refus du budget reste sous les yeux, il dit à qui s'adresser. */
  protected readonly placing = new PanelGesture();

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly order = signal<FolieShopPurchaseOrderView | null>(null);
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

  /** Refusée, la commande se relit aussi : le budget a pu bouger depuis l'ouverture. */
  async place(): Promise<void> {
    if (this.placing.busy()) {
      return;
    }
    await this.placing.run('La commande n’a pas pu être passée.', async () => {
      await this.api.place(this.id());
      this.notify.success('Commande passée.');
    });
    await this.refresh();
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
    const warehouses = this.references.warehouses();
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
    if (reading === this.reading) {
      this.order.set(order);
    }
  }
}
