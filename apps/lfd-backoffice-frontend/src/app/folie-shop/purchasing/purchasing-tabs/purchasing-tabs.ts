import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FoldViewNavComponent, type FoldViewNavItem } from 'fold-ng';

const ITEMS: readonly FoldViewNavItem[] = [
  {
    key: 'orders',
    label: 'Commandes',
    icon: 'shopping-cart',
    link: '/folie-shop/achats/commandes',
  },
  { key: 'shipments', label: 'Conteneurs', icon: 'truck', link: '/folie-shop/achats/conteneurs' },
  {
    key: 'suppliers',
    label: 'Fournisseurs',
    icon: 'company',
    link: '/folie-shop/achats/fournisseurs',
  },
];

/**
 * **Les vues des achats** de la Folie Shop, sous une seule entrée de menu
 * (`documentation/folie-shop/plan-stock.md`, S11). Aucun chemin n'est préfixe
 * d'un autre : un seul onglet s'allume.
 */
@Component({
  selector: 'app-purchasing-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldViewNavComponent],
  templateUrl: './purchasing-tabs.html',
})
export class PurchasingTabs {
  protected readonly items = ITEMS;
}
