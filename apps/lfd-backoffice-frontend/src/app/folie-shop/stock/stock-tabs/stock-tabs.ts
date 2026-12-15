import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FoldViewNavComponent, type FoldViewNavItem } from 'fold-ng';

const ITEMS: readonly FoldViewNavItem[] = [
  { key: 'items', label: 'Articles', icon: 'package', link: '/folie-shop/stock/articles' },
  {
    key: 'receipts',
    label: 'Réceptions',
    icon: 'package-check',
    link: '/folie-shop/stock/receptions',
  },
  {
    key: 'locations',
    label: 'Emplacements',
    icon: 'map-pin',
    link: '/folie-shop/stock/emplacements',
  },
  { key: 'watch', label: 'À surveiller', icon: 'alert', link: '/folie-shop/stock/a-surveiller' },
];

/**
 * **Les vues du stock** de la Folie Shop, sous une seule entrée de menu
 * (`documentation/folie-shop/plan-stock.md`, S11). Chaque onglet est une
 * route, et aucun chemin n'est préfixe d'un autre : un seul s'allume.
 */
@Component({
  selector: 'app-stock-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldViewNavComponent],
  templateUrl: './stock-tabs.html',
})
export class StockTabs {
  protected readonly items = ITEMS;
}
