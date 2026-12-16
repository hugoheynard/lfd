import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldViewNavComponent, type FoldViewNavItem } from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';

interface PurchasingView extends FoldViewNavItem {
  /** Le droit de sa route. */
  readonly permission: StaffPermission;
}

const VIEWS: readonly PurchasingView[] = [
  {
    key: 'orders',
    label: 'Commandes',
    icon: 'shopping-cart',
    link: '/folie-shop/achats/commandes',
    permission: 'folie_shop_purchasing:read',
  },
  {
    key: 'shipments',
    label: 'Conteneurs',
    icon: 'truck',
    link: '/folie-shop/achats/conteneurs',
    permission: 'folie_shop_purchasing:read',
  },
  {
    key: 'invoices',
    label: 'Factures',
    icon: 'receipt',
    link: '/folie-shop/achats/factures',
    permission: 'folie_shop_stock_value:read',
  },
  {
    key: 'returns',
    label: 'Retours',
    icon: 'undo',
    link: '/folie-shop/achats/retours',
    permission: 'folie_shop_purchasing:read',
  },
  {
    key: 'suppliers',
    label: 'Fournisseurs',
    icon: 'company',
    link: '/folie-shop/achats/fournisseurs',
    permission: 'folie_shop_purchasing:read',
  },
];

/**
 * **Les vues des achats** de la Folie Shop, sous une seule entrée de menu
 * (`documentation/folie-shop/plan-stock.md`, S11). Aucun chemin n'est préfixe
 * d'un autre : un seul onglet s'allume. Une vue dont la personne n'a pas le
 * droit ne se propose pas : son garde la renverrait ailleurs.
 */
@Component({
  selector: 'app-purchasing-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldViewNavComponent],
  templateUrl: './purchasing-tabs.html',
})
export class PurchasingTabs {
  private readonly permissions = inject(PermissionsStore);
  protected readonly items = computed<readonly FoldViewNavItem[]>(() =>
    VIEWS.filter(({ permission }) => this.permissions.can(permission)),
  );
}
