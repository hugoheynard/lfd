import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FoldViewNavComponent, type FoldViewNavItem } from 'fold-ng';

interface StockView extends FoldViewNavItem {
  readonly link: string;
}

interface StockGroup {
  readonly key: string;
  readonly label: string;
  readonly icon: NonNullable<FoldViewNavItem['icon']>;
  readonly views: readonly StockView[];
}

/**
 * Trois questions, une par groupe : qu'est-ce qu'on a, qu'est-ce qui bouge,
 * est-ce que c'est juste. Un écran neuf s'ajoute à son groupe ; « Contrôler »
 * s'ouvre avec le premier écran de comptage.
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
    ],
  },
];

/**
 * **Les vues du stock** de la Folie Shop, sous une seule entrée de menu
 * (`documentation/folie-shop/plan-stock.md`, S11), sur deux rangs : le groupe,
 * puis ses vues. Au téléphone, chaque rang tient ainsi sur une ligne.
 *
 * Chaque vue est une route, et aucun chemin n'est préfixe d'un autre : une
 * seule s'allume. Choisir un groupe ouvre sa première vue.
 */
@Component({
  selector: 'app-stock-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldViewNavComponent],
  templateUrl: './stock-tabs.html',
  styleUrl: './stock-tabs.scss',
})
export class StockTabs {
  private readonly router = inject(Router);

  protected readonly groups: readonly FoldViewNavItem[] = GROUPS.map(({ key, label, icon }) => ({
    key,
    label,
    icon,
  }));
  /** Chaque page recrée ses onglets : l'adresse se lit une fois. */
  protected readonly groupKey = signal(groupAt(this.router.url)?.key ?? 'stock');
  protected readonly views = computed(
    () => GROUPS.find(({ key }) => key === this.groupKey())?.views ?? [],
  );

  async choose(key: string): Promise<void> {
    const first = GROUPS.find((group) => group.key === key)?.views[0];
    if (first !== undefined && key !== this.groupKey()) {
      await this.router.navigateByUrl(first.link);
    }
  }
}

function groupAt(url: string): StockGroup | undefined {
  return GROUPS.find(({ views }) => views.some(({ link }) => url.startsWith(link)));
}
