import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldViewNavComponent, type FoldViewNavItem } from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ActiveTabInView } from '../../active-tab-in-view/active-tab-in-view';

interface StockView extends FoldViewNavItem {
  readonly link: string;
  /** Le droit de sa route, quand ce n'est pas `folie_shop_stock:read`. */
  readonly permission?: StaffPermission;
}

interface StockGroup {
  readonly key: string;
  readonly label: string;
  readonly icon: NonNullable<FoldViewNavItem['icon']>;
  readonly views: readonly StockView[];
}

/**
 * Quatre questions, une par groupe : qu'est-ce qu'on a, qu'est-ce qui bouge,
 * est-ce que c'est juste, combien ça vaut. La vente en ligne et les kits ont le
 * leur : ce qui se règle et ce qui en revient se lisent ensemble. Un écran neuf s'ajoute à son groupe ;
 * tout ce qui montre un montant est dans le dernier, sous son droit.
 */
const GROUPS: readonly StockGroup[] = [
  {
    key: 'stock',
    label: 'Le stock',
    icon: 'package',
    views: [
      { key: 'items', label: 'Articles', link: '/folie-shop/stock/articles' },
      { key: 'locations', label: 'Emplacements', link: '/folie-shop/stock/emplacements' },
      { key: 'watch', label: 'À surveiller', link: '/folie-shop/stock/a-surveiller' },
      { key: 'rules', label: 'Seuils', link: '/folie-shop/stock/seuils' },
      { key: 'labels', label: 'Étiquettes', link: '/folie-shop/stock/etiquettes' },
    ],
  },
  {
    key: 'moves',
    label: 'Mouvements',
    icon: 'swap',
    views: [
      { key: 'receipts', label: 'Réceptions', link: '/folie-shop/stock/receptions' },
      { key: 'transfers', label: 'Transferts', link: '/folie-shop/stock/transferts' },
      { key: 'web', label: 'Web', link: '/folie-shop/stock/web' },
      { key: 'bins', label: 'Rangement', link: '/folie-shop/stock/rangement' },
      { key: 'replenishment', label: 'Réassort', link: '/folie-shop/stock/reassort' },
    ],
  },
  {
    key: 'online',
    label: 'Vente en ligne',
    icon: 'globe',
    views: [
      { key: 'web-sources', label: 'Boutiques', link: '/folie-shop/stock/boutiques-en-ligne' },
      { key: 'preorders', label: 'Précommandes', link: '/folie-shop/stock/precommandes' },
      { key: 'returns', label: 'Retours clients', link: '/folie-shop/stock/retours-clients' },
    ],
  },
  {
    key: 'kits',
    label: 'Kits',
    icon: 'gift',
    views: [
      { key: 'recipes', label: 'Recettes', link: '/folie-shop/stock/kits' },
      { key: 'kit-orders', label: 'Assemblages', link: '/folie-shop/stock/assemblages' },
    ],
  },
  {
    key: 'control',
    label: 'Contrôler',
    icon: 'check-circle',
    views: [
      { key: 'counts', label: 'Inventaires', link: '/folie-shop/stock/inventaires' },
      { key: 'due', label: 'À compter', link: '/folie-shop/stock/a-compter' },
      { key: 'write-offs', label: 'Pertes', link: '/folie-shop/stock/pertes' },
      { key: 'sales', label: 'Ventes', link: '/folie-shop/stock/ventes' },
      { key: 'discrepancies', label: 'Écarts', link: '/folie-shop/stock/ecarts' },
    ],
  },
  {
    key: 'value',
    label: 'Valeur',
    icon: 'coins',
    views: [
      {
        key: 'now',
        label: 'Ce qu’il vaut',
        link: '/folie-shop/stock/valeur',
        permission: 'folie_shop_stock_value:read',
      },
      {
        key: 'period',
        label: 'Période',
        link: '/folie-shop/stock/periode',
        permission: 'folie_shop_stock_value:read',
      },
      {
        key: 'approvals',
        label: 'Approbations',
        link: '/folie-shop/stock/approbations',
        permission: 'folie_shop_stock_value:read',
      },
    ],
  },
];

/**
 * **Les vues du stock** de la Folie Shop, sous une seule entrée de menu
 * (`documentation/folie-shop/plan-stock.md`, S11), sur deux rangs : le groupe,
 * puis ses vues. Au téléphone, un rang défile en largeur, et
 * l'onglet ouvert y est centré à l'arrivée.
 *
 * Chaque vue est une route, et aucun chemin n'est préfixe d'un autre : une
 * seule s'allume. Choisir un groupe ouvre sa première vue. Une vue dont la
 * personne n'a pas le droit ne se propose pas : son garde la renverrait ailleurs.
 */
@Component({
  selector: 'app-stock-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActiveTabInView, FoldViewNavComponent],
  templateUrl: './stock-tabs.html',
  styleUrl: './stock-tabs.scss',
})
export class StockTabs {
  private readonly router = inject(Router);

  private readonly permissions = inject(PermissionsStore);
  private readonly open = computed<readonly StockGroup[]>(() =>
    GROUPS.map((group) => ({
      ...group,
      views: group.views.filter(({ permission }) =>
        this.permissions.can(permission ?? 'folie_shop_stock:read'),
      ),
    })).filter(({ views }) => views.length > 0),
  );
  protected readonly groups = computed<readonly FoldViewNavItem[]>(() =>
    this.open().map(({ key, label, icon }) => ({ key, label, icon })),
  );
  /** Chaque page recrée ses onglets : l'adresse se lit une fois. */
  protected readonly groupKey = signal(groupAt(this.router.url)?.key ?? 'stock');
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

function groupAt(url: string): StockGroup | undefined {
  return GROUPS.find(({ views }) => views.some(({ link }) => url.startsWith(link)));
}
