import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldViewNavComponent, type FoldViewNavItem } from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ActiveTabInView } from '../../active-tab-in-view/active-tab-in-view';

interface PurchasingView extends FoldViewNavItem {
  readonly link: string;
  /** Les droits de sa route, quand ce n'est pas le seul `folie_shop_purchasing:read`. */
  readonly permissions?: readonly StaffPermission[];
}

interface PurchasingGroup {
  readonly key: string;
  readonly label: string;
  readonly icon: NonNullable<FoldViewNavItem['icon']>;
  readonly views: readonly PurchasingView[];
}

/** Deux questions : où en est ce qu'on a commandé, et que faut-il commander. */
const GROUPS: readonly PurchasingGroup[] = [
  {
    key: 'order',
    label: 'Commander',
    icon: 'shopping-cart',
    views: [
      { key: 'orders', label: 'Commandes', link: '/folie-shop/achats/commandes' },
      { key: 'shipments', label: 'Conteneurs', link: '/folie-shop/achats/conteneurs' },
      {
        key: 'invoices',
        label: 'Factures',
        link: '/folie-shop/achats/factures',
        permissions: ['folie_shop_stock_value:read'],
      },
      { key: 'returns', label: 'Retours', link: '/folie-shop/achats/retours' },
      { key: 'suppliers', label: 'Fournisseurs', link: '/folie-shop/achats/fournisseurs' },
    ],
  },
  {
    key: 'plan',
    label: 'Planifier',
    icon: 'planning',
    views: [
      { key: 'proposals', label: 'Propositions', link: '/folie-shop/achats/propositions' },
      { key: 'seasons', label: 'Saisons', link: '/folie-shop/achats/saisons' },
      {
        key: 'budget',
        label: 'Budget',
        link: '/folie-shop/achats/budget',
        // Ses montants, et la liste des saisons pour en choisir une.
        permissions: ['folie_shop_purchasing:read', 'folie_shop_stock_value:read'],
      },
      { key: 'forecasts', label: 'Prévisions', link: '/folie-shop/achats/previsions' },
      { key: 'settings', label: 'Réglages', link: '/folie-shop/achats/reglages' },
    ],
  },
];

const DEFAULT_PERMISSIONS: readonly StaffPermission[] = ['folie_shop_purchasing:read'];

/**
 * **Les vues des achats** de la Folie Shop, sous une seule entrée de menu
 * (`documentation/folie-shop/plan-stock.md`, S11), sur deux rangs comme celles
 * du stock : le groupe, puis ses vues. Aucun chemin n'est préfixe d'un autre :
 * une seule s'allume. Choisir un groupe ouvre sa première vue. Une vue dont la
 * personne n'a pas le droit ne se propose pas : son garde la renverrait ailleurs.
 */
@Component({
  selector: 'app-purchasing-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActiveTabInView, FoldViewNavComponent],
  templateUrl: './purchasing-tabs.html',
  styleUrl: './purchasing-tabs.scss',
})
export class PurchasingTabs {
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsStore);

  private readonly open = computed<readonly PurchasingGroup[]>(() =>
    GROUPS.map((group) => ({
      ...group,
      views: group.views.filter(({ permissions = DEFAULT_PERMISSIONS }) =>
        permissions.every((permission) => this.permissions.can(permission)),
      ),
    })).filter(({ views }) => views.length > 0),
  );
  protected readonly groups = computed<readonly FoldViewNavItem[]>(() =>
    this.open().map(({ key, label, icon }) => ({ key, label, icon })),
  );
  /** Chaque page recrée ses onglets : l'adresse se lit une fois. */
  protected readonly groupKey = signal(groupAt(this.router.url)?.key ?? 'order');
  protected readonly views = computed(
    () => this.open().find(({ key }) => key === this.groupKey())?.views ?? [],
  );

  protected readonly groupIndex = computed(() =>
    this.open().findIndex(({ key }) => key === this.groupKey()),
  );
  protected readonly viewIndex = computed(() =>
    this.views().findIndex(({ link }) => this.router.url.startsWith(link)),
  );

  async choose(key: string): Promise<void> {
    const first = this.open().find((group) => group.key === key)?.views[0];
    if (first !== undefined && key !== this.groupKey()) {
      await this.router.navigateByUrl(first.link);
    }
  }
}

function groupAt(url: string): PurchasingGroup | undefined {
  return GROUPS.find(({ views }) => views.some(({ link }) => url.startsWith(link)));
}
