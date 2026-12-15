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
import type { FolieShopShipmentView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldDangerZoneComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { PageGestures } from '../data/gestures';
import {
  PurchasingWarehousesService,
  type WarehousesRead,
} from '../data/purchasing-warehouses.service';
import { ShipmentsService } from '../data/shipments.service';
import { PackingListsCard } from '../packing-lists-card/packing-lists-card';
import { ShipmentCostsCard } from '../shipment-costs-card/shipment-costs-card';
import { ShipmentDatesCard } from '../shipment-dates-card/shipment-dates-card';
import { ShipmentDetailsCard } from '../shipment-details-card/shipment-details-card';
import { ShipmentLinesCard } from '../shipment-lines-card/shipment-lines-card';

/**
 * **Un conteneur** (`documentation/folie-shop/plan-stock.md`, § 4.4) : son
 * voyage, son contenu, ses listes de colisage, et ses frais pour qui a le
 * droit de la valeur. Sa réception se fait au stock, pas ici.
 *
 * À l'ouverture : **1 appel** pour le conteneur, 1 pour les entrepôts sous le
 * droit du stock, 1 par liste de colisage, 1 pour les frais sous leur droit.
 */
@Component({
  selector: 'app-shipment-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldDangerZoneComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    PackingListsCard,
    RouterLink,
    ShipmentCostsCard,
    ShipmentDatesCard,
    ShipmentDetailsCard,
    ShipmentLinesCard,
  ],
  templateUrl: './shipment-page.html',
  styleUrl: './shipment-page.scss',
})
export class ShipmentPage {
  private readonly api = inject(ShipmentsService);
  private readonly warehousesApi = inject(PurchasingWarehousesService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly gestures = new PageGestures();

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly shipment = signal<FolieShopShipmentView | null>(null);
  protected readonly warehouses = signal<WarehousesRead | null>(null);
  protected readonly title = computed(() => {
    const shipment = this.shipment();
    return shipment === null ? 'Conteneur' : `Conteneur ${shipment.reference}`;
  });
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));
  protected readonly canSeeValue = computed(() =>
    this.permissions.can('folie_shop_stock_value:read'),
  );

  constructor() {
    void this.loadWarehouses();
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  async loadWarehouses(): Promise<void> {
    this.warehouses.set(null);
    this.warehouses.set(await this.warehousesApi.read());
  }

  /** Relit sans vider l'écran. */
  async refresh(): Promise<void> {
    try {
      this.shipment.set(await this.api.one(this.id()));
    } catch (error) {
      this.notify.error(error, 'Le conteneur n’a pas pu être relu : rechargez la page.');
    }
  }

  async cancel(): Promise<void> {
    const done = await this.gestures.run(
      'Conteneur annulé.',
      'Le conteneur n’a pas pu être annulé.',
      () => this.api.cancel(this.id()),
    );
    if (done) {
      await this.refresh();
    }
  }

  async declareLost(): Promise<void> {
    const done = await this.gestures.run(
      'Conteneur déclaré perdu.',
      'Le conteneur n’a pas pu être déclaré perdu.',
      () => this.api.declareLost(this.id()),
    );
    if (done) {
      await this.refresh();
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      this.shipment.set(await this.api.one(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
