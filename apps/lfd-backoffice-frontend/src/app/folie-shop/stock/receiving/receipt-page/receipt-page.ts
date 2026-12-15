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
import type { FolieShopStockLocationView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { factWhen } from '../../../../shared/journal/units';
import { StockLocationsService } from '../../data/stock-locations.service';
import { ScanQueueBanner } from '../../scan/scan-queue-banner/scan-queue-banner';
import { ReceiptDesk } from '../data/receipt-desk';
import { ReceiptAddressCard } from '../receipt-address-card/receipt-address-card';
import { ReceiptCountingCard } from '../receipt-counting-card/receipt-counting-card';
import { ReceiptItemsCard } from '../receipt-items-card/receipt-items-card';
import { ReceiptSetAsideCard } from '../receipt-set-aside-card/receipt-set-aside-card';
import { ReceiptUnexpectedCard } from '../receipt-unexpected-card/receipt-unexpected-card';
import { ReceiptValidationCard } from '../receipt-validation-card/receipt-validation-card';
import { ReceiptValueCard } from '../receipt-value-card/receipt-value-card';

/**
 * **Une réception** (`documentation/folie-shop/plan-stock.md`, § 5.6, § 6) :
 * compter, traiter ce qui ne se reconnaît pas ou n'était pas annoncé, valider.
 *
 * À l'ouverture : **2 appels** (la réception, les emplacements), 1 de plus
 * sous le droit de la valeur. Puis 2 par lot de lectures : l'envoi, et la
 * relecture.
 */
@Component({
  selector: 'app-receipt-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    ReceiptAddressCard,
    ReceiptCountingCard,
    ReceiptItemsCard,
    ReceiptSetAsideCard,
    ReceiptUnexpectedCard,
    ReceiptValidationCard,
    ReceiptValueCard,
    RouterLink,
    ScanQueueBanner,
  ],
  providers: [ReceiptDesk],
  templateUrl: './receipt-page.html',
  styleUrl: './receipt-page.scss',
})
export class ReceiptPage {
  protected readonly desk = inject(ReceiptDesk);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  protected readonly title = computed(() => {
    const receipt = this.desk.receipt();
    return receipt === null ? 'Réception' : `Réception du conteneur ${receipt.shipmentReference}`;
  });
  protected readonly canSeeValue = computed(() =>
    this.permissions.can('folie_shop_stock_value:read'),
  );
  protected readonly counting = computed(
    () =>
      this.permissions.can('folie_shop_stock:write') && this.desk.receipt()?.status === 'counting',
  );
  protected readonly validatedAt = computed(() => {
    const at = this.desk.receipt()?.validatedAt ?? null;
    return at === null ? null : factWhen(at);
  });
  protected readonly hasUnannounced = computed(() => {
    const receipt = this.desk.receipt();
    return (
      receipt !== null &&
      (receipt.unexpected.length > 0 || receipt.lines.some((line) => line.attached))
    );
  });
  /** Réception validée et file vide : le bandeau n'a plus rien à dire. */
  protected readonly queue = computed(() => {
    const session = this.desk.session();
    const kept = this.desk.waiting().length + (session?.others().length ?? 0);
    return this.counting() || kept > 0 ? session : null;
  });

  constructor() {
    void this.loadLocations();
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      await this.desk.open(id);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Des noms seulement : sans eux, on compte et on valide quand même. */
  private async loadLocations(): Promise<void> {
    try {
      this.locations.set(await this.locationsApi.list('active'));
    } catch {
      this.locations.set([]);
    }
  }
}
