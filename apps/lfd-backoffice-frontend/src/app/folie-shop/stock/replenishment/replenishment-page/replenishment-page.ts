import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type {
  FolieShopReplenishmentProposalView,
  FolieShopReplenishmentRouteView,
  FolieShopUnmetNeedView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PageGestures } from '../../../purchasing/data/gestures';
import { articleName } from '../../data/article-name';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { ReplenishmentService } from '../data/replenishment.service';
import { ReplenishmentRouteCard } from '../replenishment-route-card/replenishment-route-card';

type Route = FolieShopReplenishmentRouteView;

const UNMET_COLUMNS: readonly FoldTableColumn<FolieShopUnmetNeedView>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'location', label: 'Pour', value: (row) => row.location.name },
  { key: 'missing', label: 'Pièces manquantes', numeric: true, value: (row) => row.missing },
];

function routeKey({ origin, destination }: Route): string {
  return `${origin.id}/${destination.id}`;
}

/**
 * **Ce qu'il faudrait envoyer aux points de vente**
 * (`documentation/folie-shop/plan-stock.md`, § 10.1), trajet par trajet, et ce
 * qu'aucun entrepôt ne peut servir. Rien ne part seul : un trajet devient un
 * brouillon de transfert, que l'équipe relit.
 *
 * **1 appel** à l'ouverture, 1 par brouillon créé. Après un refus, les
 * propositions se relisent : c'est qu'elles ont changé.
 */
@Component({
  selector: 'app-replenishment-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    ReplenishmentRouteCard,
    RouterLink,
    StockTabs,
  ],
  templateUrl: './replenishment-page.html',
  styleUrl: './replenishment-page.scss',
})
export class ReplenishmentPage {
  private readonly api = inject(ReplenishmentService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
  protected readonly gestures = new PageGestures();

  protected readonly unmetColumns = UNMET_COLUMNS;
  protected readonly unmetKey = (row: FolieShopUnmetNeedView): string =>
    `${row.location.id}/${row.sku}`;
  protected readonly routeKey = routeKey;
  protected readonly proposal = signal<FolieShopReplenishmentProposalView | null>(null);
  protected readonly failure = signal<string | null>(null);
  protected readonly drafting = signal<string | null>(null);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.proposal.set(null);
    this.failure.set(null);
    try {
      this.proposal.set(await this.api.proposals());
    } catch (error) {
      this.failure.set(httpErrorMessage(error, 'Le serveur ne répond pas.'));
    }
  }

  async draft(route: Route): Promise<void> {
    if (this.gestures.busy()) {
      return;
    }
    const payload = {
      originLocationId: route.origin.id,
      destinationLocationId: route.destination.id,
    };
    let transferId = '';
    this.drafting.set(routeKey(route));
    const done = await this.gestures.run(
      'Brouillon créé : relisez-le avant de le préparer.',
      'Le brouillon n’a pas pu être créé.',
      async () => {
        const { id } = await sentOnce(this.intents, JSON.stringify(payload), (key) =>
          this.api.draft(payload, key),
        );
        transferId = id;
      },
    );
    this.drafting.set(null);
    if (done) {
      await this.router.navigate(['/folie-shop/stock/transferts', transferId]);
    } else {
      await this.load();
    }
  }
}
