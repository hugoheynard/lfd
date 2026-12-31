import { searchProducts, type ProductSearchKeys } from '@lfd/b2b-ui/search';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import {
  FoldEmptyStateComponent,
  FoldNavLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';
import type { CatalogItemView, CustomerSkuStat } from '@lfd/contracts';
import type { CustomerShelfPricesView } from '@lfd/backoffice-contracts';
import {
  CatalogShelfNav,
  catalogShelves,
  shelfTreeOf,
  UNKNOWN_FAMILY_LABEL,
  ProductRow,
  ProductSearch,
  type CatalogOrder,
  type CatalogShelf,
} from '@lfd/b2b-ui/catalog';
import { formatOrderDate, paidLinesOf } from '@lfd/b2b-ui/order';

import type { CartStore } from '../cart.store';
import { HistoriqueCommandes } from '../historique-commandes/historique-commandes';
import { shelfPriceIndexOf, type ShelfPriceIndex } from '../customer-shelf-prices';
import {
  ALL_FAMILIES,
  familyShelvesOf,
  inChosenShelf,
  SHELF_NAV_LABELS,
  shelfIdOf,
} from '../catalog-shelf-filter';
import {
  fromCatalog,
  fromHabit,
  fromOrderLine,
  type PastOrder,
  type PastOrderRow,
  type ProposedLine,
} from './proposed-line';
import { narrowViewport } from '../../../shared/viewport/narrow-viewport';

/** Les trois façons de regarder ce qu'on peut ajouter. */
export type SourceKind = 'habituels' | 'catalogue' | 'commande';

/**
 * La colonne de gauche : **d'où viennent les articles**.
 *
 * Trois sources en onglets — le catalogue, ses commandes, ses habitudes — et
 * c'est tout ce que l'écran contient avec le panier. L'historique occupait une
 * troisième colonne ; elle restait là, à prendre un tiers de la largeur, pendant
 * qu'on parcourait le catalogue ou les habitudes, c'est-à-dire les deux tiers du
 * temps.
 *
 * **L'onglet « Ses commandes » se dédouble** : la liste à gauche, la commande
 * choisie à droite avec ses lignes et leurs quantités. Le geste — cliquer une
 * commande, en voir le détail, tout reprendre — se joue alors dans un seul
 * onglet, au lieu de traverser l'écran.
 *
 * Les rangées viennent de `@lfd/b2b-ui/catalog`, comme celles du catalogue
 * client : cet écran avait commencé par les réécrire, et les avait réécrites en
 * moins bien — sans colisage, et avec sa propre idée de la mise en page.
 */
@Component({
  selector: 'app-source-produits',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ProductSearch,
    FoldEmptyStateComponent,
    FoldNavLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    CatalogShelfNav,
    HistoriqueCommandes,
    NgTemplateOutlet,
    ProductRow,
  ],
  templateUrl: './source-produits.html',
  styleUrl: './source-produits.scss',
})
export class SourceProduits {
  readonly kind = input.required<SourceKind>();
  readonly catalogue = input.required<readonly CatalogItemView[]>();
  readonly habits = input.required<readonly CustomerSkuStat[]>();
  /** La commande choisie à gauche, ou `null` tant qu'aucune ne l'est. */
  readonly order = input<PastOrder | null>(null);
  /** L'historique du compte : le volet gauche de l'onglet « Ses commandes ». */
  readonly orders = input.required<readonly PastOrderRow[]>();
  readonly selectedOrderId = input<string | null>(null);
  /** Le panier, pour afficher ce qui y est déjà — lu, jamais muté ici. */
  readonly cart = input.required<CartStore>();
  /**
   * Le reste en vitrine par SKU, au « Retrait immédiat » du comptoir (lot L6)
   * — dit sur chaque rangée du catalogue. `null` hors raccourci.
   */
  readonly shelfLeft = input<ReadonlyMap<string, number> | null>(null);
  /**
   * Les prix du rayon de ce client (plan liste au prix du client, L2), posés
   * sur la liste par SKU. `null` = pas de table : la liste reste au prix
   * d'étiquette, et la page le dit.
   */
  readonly shelfPrices = input<CustomerShelfPricesView | null>(null);

  readonly kindChange = output<SourceKind>();
  /** Une commande choisie dans le volet gauche — la page va la relire en détail. */
  readonly selectOrder = output<string>();
  readonly add = output<ProposedLine>();
  /**
   * Une rangée déjà au panier change sa ligne : la quantité est **absolue**
   * (0 = retirer), et le panier la ramène à la règle de l'article.
   */
  readonly quantityChange = output<CatalogOrder>();
  /** « Tout reprendre » : les lignes d'une commande, d'un coup. */
  readonly addAll = output<readonly ProposedLine[]>();

  protected readonly search = signal('');

  /**
   * Le rayon choisi au rail — « Tout » par défaut (2026-11-03). Le même filtre
   * que la boutique : une parente montre son sous-arbre entier. Il se combine
   * à la recherche au lieu de s'effacer devant elle : le commercial cherche
   * souvent DANS un rayon.
   */
  protected readonly shelf = signal<string>(ALL_FAMILIES);
  protected readonly allFamilies = ALL_FAMILIES;
  protected readonly shelfLabels = SHELF_NAV_LABELS;

  /** Les pastilles du rail : les familles des articles et leurs parentes. */
  protected readonly familyShelves = computed(() =>
    familyShelvesOf(this.catalogue(), SHELF_NAV_LABELS.all, UNKNOWN_FAMILY_LABEL),
  );
  private readonly shelfTree = computed(() => shelfTreeOf(this.familyShelves().entries));
  /** Ce que le rail compte : chaque article sous son rayon. */
  protected readonly shelfItems = computed(() =>
    this.catalogue().map((item) => ({ shelfId: shelfIdOf(item) })),
  );

  /** Le catalogue filtré par le rayon choisi et la recherche, à plat. */
  protected readonly matching = computed(() => {
    const tree = this.shelfTree();
    const chosen = this.shelf();
    return searchProducts(
      this.catalogue().filter((item) => inChosenShelf(tree, item, chosen)),
      this.search(),
      CATALOGUE_SEARCH,
    );
  });

  /**
   * Les rayons du catalogue filtré, en une seule liste qui défile (Hugo,
   * 2026-11-03) : plus de pages, un rayon ne se coupe plus en deux.
   */
  /** La jointure : la table de ce client indexée par SKU. */
  private readonly priceIndex = computed<ShelfPriceIndex | null>(() =>
    shelfPriceIndexOf(this.shelfPrices()),
  );

  protected readonly shelves = computed<readonly CatalogShelf<ProposedLine>[]>(() => {
    return catalogShelves(this.matching(), (item) => item.family).map((shelf) => ({
      ...shelf,
      items: shelf.items.map((item) => fromCatalog(item, this.shelfLeft(), this.priceIndex())),
    }));
  });

  /**
   * Le catalogue par SKU : l'unité de vente, le pas et le minimum d'un article
   * se lisent là (P5) — une habitude ou une vieille commande ne les portent pas.
   */
  private readonly bySku = computed(
    () => new Map(this.catalogue().map((item) => [item.sku, item] as const)),
  );

  /** Ce que ce client reprend, filtré par la même recherche. */
  protected readonly habitLines = computed<readonly ProposedLine[]>(() =>
    searchProducts(this.habits(), this.search(), HABIT_SEARCH).map((stat) =>
      fromHabit(stat, this.bySku().get(stat.sku), this.priceIndex()),
    ),
  );

  /**
   * Les lignes PAYÉES de la commande choisie — avec LEURS quantités, c'est tout
   * l'intérêt. Son cadeau ne se reprend pas : ajouté, il deviendrait un achat.
   */
  protected readonly orderLines = computed<readonly ProposedLine[]>(() => {
    const order = this.order();
    return order === null
      ? []
      : paidLinesOf(order.lines).map((line) =>
          fromOrderLine(line, this.bySku().get(line.sku), this.priceIndex()),
        );
  });

  /** « Tout reprendre » ne reprend que ce qui s'ajoute encore pour ce client. */
  protected readonly addableOrderLines = computed(() =>
    this.orderLines().filter((line) => line.available),
  );

  protected readonly orderDate = computed(() => {
    const order = this.order();
    return order === null ? '' : formatOrderDate(order.placedAt);
  });

  /**
   * Les trois sources, en onglets ARIA (`fold-tabs`) et non en nav routée : on
   * change de **vue sur la même page**, l'adresse ne bouge pas. Au téléphone,
   * les trois libellés restent et les icônes s'effacent (Hugo, 2026-11-28) :
   * c'est le mot qui dit la source, et les trois ne tenaient pas avec elles.
   *
   * Le catalogue ouvre le bal : c'est la source qui a toujours quelque chose à
   * montrer, y compris pour un compte qui n'a jamais rien commandé.
   */
  protected readonly tabItems = computed<FoldTabItem[]>(() => {
    const tabs: FoldTabItem[] = [
      { key: 'catalogue', label: 'Catalogue', icon: 'grid' },
      { key: 'commande', label: 'Ses commandes', icon: 'receipt', badge: this.orders().length },
      { key: 'habituels', label: 'Ses habitudes', icon: 'repeat', badge: this.habitLines().length },
    ];
    return this.phone() ? tabs.map(({ icon: _icon, ...tab }) => tab) : tabs;
  });

  /** Le téléphone : les onglets sans icône, la recherche sans son compte. */
  protected readonly phone = narrowViewport();

  /** Ce qui est déjà au panier pour ce SKU — la pastille de la rangée. */
  protected inCart(sku: string): number {
    return this.cart().quantityOf(sku);
  }

  /** La barre écrit une clé ; on la relaie telle quelle au parent, qui décide. */
  protected onTab(key: string): void {
    this.kindChange.emit(key as SourceKind);
  }

  /**
   * Le « + » d'une rangée hors panier rend son plancher (le minimum, au pas du
   * mode unité/colis choisi). La source propose parfois plus — la moyenne d'un
   * habitué, la quantité d'une ancienne commande, dite dans l'indice : on prend
   * la plus grande des deux, et le champ de la rangée la corrige ensuite.
   */
  protected onRowAction(line: ProposedLine, chosen: CatalogOrder): void {
    this.add.emit({ ...line, quantity: Math.max(line.quantity, chosen.quantity) });
  }
}

/** Un article du catalogue se cherche aussi par le nom de sa famille. */
const CATALOGUE_SEARCH: ProductSearchKeys<CatalogItemView> = {
  nameOf: (item) => item.name,
  skuOf: (item) => item.sku,
  extraOf: (item) => item.family?.name ?? '',
};

const HABIT_SEARCH: ProductSearchKeys<CustomerSkuStat> = {
  nameOf: (stat) => stat.productName,
  skuOf: (stat) => stat.sku,
};
