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
import { momentLabel } from '../../../data/day-label';
import { StockLocationsService } from '../../data/stock-locations.service';
import { activeBins, type BinChoice } from '../../data/stock-places';
import { namedList } from '../../receiving/data/named-list';
import { ScanQueueBanner } from '../../scan/scan-queue-banner/scan-queue-banner';
import { CountFinishCard } from '../count-finish-card/count-finish-card';
import { CountLinesCard } from '../count-lines-card/count-lines-card';
import { CountScanCard } from '../count-scan-card/count-scan-card';
import { CountSetAsideCard } from '../count-set-aside-card/count-set-aside-card';
import { CountDesk } from '../data/count-desk';
import { COUNT_SCOPE_LABELS } from '../data/count-words';

/**
 * **Un inventaire** (`documentation/folie-shop/plan-stock.md`, § 5.8, § 6) :
 * compter au scan ou à la main, voir ce qui reste, finir ou abandonner.
 *
 * L'attendu se montre pendant le comptage : le plan ne demande pas de compter à
 * l'aveugle. Aucune valeur n'est lue ici.
 *
 * À l'ouverture : **2 appels** (l'inventaire, les emplacements). Puis 2 par lot
 * de lectures : l'envoi, et la relecture.
 */
@Component({
  selector: 'app-count-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CountFinishCard,
    CountLinesCard,
    CountScanCard,
    CountSetAsideCard,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
    ScanQueueBanner,
  ],
  providers: [CountDesk],
  templateUrl: './count-page.html',
  styleUrl: './count-page.scss',
})
export class CountPage {
  protected readonly desk = inject(CountDesk);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  protected readonly locationsFailed = signal(false);

  protected readonly title = computed(() =>
    `Inventaire ${this.desk.count()?.reference ?? ''}`.trimEnd(),
  );
  protected readonly where = computed(() => {
    const count = this.desk.count();
    return count === null
      ? ''
      : `${count.location.name}. ${COUNT_SCOPE_LABELS[count.scope.kind]}. Ouvert le ${momentLabel(count.openedAt)}.`;
  });
  /** Les adresses de l'emplacement, ou celles que l'inventaire a choisies. */
  protected readonly bins = computed<readonly BinChoice[]>(() => {
    const count = this.desk.count();
    if (count === null) {
      return [];
    }
    const { scope, lines } = count;
    const location = this.locations().find(({ id }) => id === count.location.id);
    // Sans les emplacements, les adresses des lignes suffisent à compter ce qui est attendu.
    const known =
      location === undefined
        ? [...new Map(lines.map(({ binId, binCode }) => [binId, binCode]))].map(([id, code]) => ({
            id,
            code,
          }))
        : activeBins(location, this.locations());
    return scope.kind === 'bins' ? known.filter(({ id }) => scope.binIds.includes(id)) : known;
  });

  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly counting = computed(
    () => this.canWrite() && this.desk.count()?.status === 'counting',
  );
  /** Il se finit ou s'abandonne encore. */
  protected readonly open = computed(() => {
    const status = this.desk.count()?.status;
    return this.canWrite() && (status === 'counting' || status === 'pending_approval');
  });
  protected readonly canApprove = computed(() =>
    this.permissions.can('folie_shop_stock_value:read'),
  );
  protected readonly released = computed(() => {
    const holders = this.desk.count()?.releasedHolders ?? [];
    return holders.length === 0 ? null : namedList(holders);
  });
  protected readonly settledAt = computed(() => {
    const count = this.desk.count();
    const at = count?.validatedAt ?? count?.cancelledAt ?? null;
    return at === null ? '' : momentLabel(at);
  });
  /** Inventaire clos et file vide : le bandeau n'a plus rien à dire. */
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

  async loadLocations(): Promise<void> {
    this.locationsFailed.set(false);
    try {
      this.locations.set(await this.locationsApi.list('active'));
    } catch {
      this.locationsFailed.set(true);
    }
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
}
