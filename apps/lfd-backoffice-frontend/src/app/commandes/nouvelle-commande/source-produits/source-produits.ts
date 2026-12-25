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
import type { AdminOrderRow, CatalogItemView, CustomerSkuStat, OrderView } from '@lfd/contracts';
import type { CustomerShelfPricesView } from '@lfd/backoffice-contracts';
import {
  CatalogShelfNav,
  catalogShelves,
  shelfTreeOf,
  UNKNOWN_FAMILY_LABEL,
  firstSaleQuantityOf,
  pieceMultipleOf,
  ProductRow,
  ProductSearch,
  saleQuantityLabel,
  saleStepOf,
  settleSaleQuantity,
  toCatalogProduct,
  type CatalogOrder,
  type CatalogProduct,
  type CatalogShelf,
} from '@lfd/b2b-ui/catalog';
import { formatCents, formatMillicents, formatOrderDate, paidLinesOf } from '@lfd/b2b-ui/order';

import type { CartStore } from '../cart.store';
import { HistoriqueCommandes } from '../historique-commandes/historique-commandes';
import { shelfHintOf } from '../immediate-pickup';
import {
  ABSENT_LABEL,
  lockedLabelOf,
  shelfPriceIndexOf,
  shelfPricingOf,
  type ShelfPriceIndex,
  type ShelfPricing,
} from '../customer-shelf-prices';
import {
  ALL_FAMILIES,
  familyShelvesOf,
  inChosenShelf,
  SHELF_NAV_LABELS,
  shelfIdOf,
} from '../catalog-shelf-filter';
import { narrowViewport } from '../../../shared/viewport/narrow-viewport';

/**
 * Une ligne proposée : le produit tel que la rangée partagée le rend, plus la
 * **raison** de sa présence — ce que cette source-là sait dire de lui.
 */
export interface ProposedLine {
  readonly product: CatalogProduct;
  /**
   * Prix unitaire HT en **millicentimes**. La rangée affiche `product.price`, déjà
   * formaté ; le panier, lui, a besoin du nombre pour sommer. Deux
   * représentations du même prix, et c'est assumé : formater dans le panier
   * puis reparser à l'addition serait pire.
   */
  readonly unitPriceMillicents: number;
  /** Une seconde ligne d'écran : « 12 commandes · 480 pcs », « ×24 ». */
  readonly hint: string;
  /** La quantité que la source suggère : 1 au catalogue, celle d'une commande. */
  readonly quantity: number;
  /** Faux = plus au catalogue, ou pas au rayon du client : montré, pas proposable à l'ajout. */
  readonly available: boolean;
  /** « HT » au prix d'un pro, « TTC » au prix d'un particulier. */
  readonly priceSuffix: string;
  /** Le prix barré du rayon du client, déjà formaté ; absent s'il n'y a rien à barrer. */
  readonly struckPrice?: string;
  /** Ce que dit la rangée d'un article qui ne s'ajoute pas. */
  readonly unavailableLabel: string;
}

const RETIRED_LABEL = 'Retiré du catalogue';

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
  readonly order = input<OrderView | null>(null);
  /** L'historique du compte : le volet gauche de l'onglet « Ses commandes ». */
  readonly orders = input.required<readonly AdminOrderRow[]>();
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

/**
 * Pose le sort d'un SKU au rayon du client sur une rangée : son prix (barré
 * s'il le faut), ou l'impossibilité de l'ajouter. Sans table, rien ne change.
 */
function withShelfPricing(line: ProposedLine, pricing: ShelfPricing | null): ProposedLine {
  if (pricing === null) {
    return line;
  }
  if (pricing.kind !== 'priced') {
    return {
      ...line,
      product: { ...line.product, outOfStock: true },
      available: false,
      unavailableLabel: pricing.kind === 'locked' ? pricing.label : ABSENT_LABEL,
    };
  }
  return {
    ...line,
    product: { ...line.product, price: pricing.price },
    unitPriceMillicents: pricing.unitPriceMillicents,
    priceSuffix: pricing.suffix,
    ...(pricing.struckFrom === null
      ? {}
      : { struckPrice: `${pricing.struckFrom} ${pricing.suffix}` }),
  };
}

/** Bloque une rangée sans toucher son prix : une ligne passée garde le sien. */
function withShelfAvailability(line: ProposedLine, pricing: ShelfPricing | null): ProposedLine {
  return pricing === null || pricing.kind === 'priced' ? line : withShelfPricing(line, pricing);
}

function fromCatalog(
  item: CatalogItemView,
  shelfLeft: ReadonlyMap<string, number> | null,
  prices: ShelfPriceIndex | null,
): ProposedLine {
  const product = toCatalogProduct(item);
  const left = shelfLeft?.get(item.sku);
  const line: ProposedLine = {
    product,
    unitPriceMillicents: item.unitPriceMillicents,
    hint:
      left === undefined
        ? item.sku
        : `${item.sku} · ${shelfHintOf(left, item.saleUnit ?? 'piece')}`,
    quantity: product.minimum ?? 1,
    available: product.outOfStock !== true,
    priceSuffix: 'HT',
    unavailableLabel: RETIRED_LABEL,
  };
  // Un article que le catalogue rend déjà indisponible le reste, quel que soit son prix.
  return product.outOfStock === true
    ? line
    : withShelfPricing(line, shelfPricingOf(prices, item.sku));
}

/**
 * Ce que la rangée doit savoir d'un article au poids — l'unité, le pas, le
 * minimum, « / kg » —, repris du catalogue (P5). Rien pour une pièce, ni pour
 * un SKU que le catalogue ne connaît plus.
 */
function saleTermsOf(item: CatalogItemView | undefined): Partial<CatalogProduct> {
  if (item === undefined) {
    return {};
  }
  const { saleUnit, step, minimum, unit, outOfStock, multiple } = toCatalogProduct(item);
  if (saleUnit !== 'weight') {
    // Une pièce n'apporte que son multiple de commande, que le serveur tient
    // pour l'équipe (`plan-multiple-de-commande.md`, Q5) ; pas son minimum :
    // l'équipe n'y est pas tenue (décidé par Hugo le 2026-11-23).
    return multiple === undefined ? {} : { multiple };
  }
  return {
    saleUnit,
    unit: unit ?? '/ kg',
    ...(step === undefined ? {} : { step }),
    ...(minimum === undefined ? {} : { minimum }),
    ...(outOfStock === undefined ? {} : { outOfStock }),
  };
}

/**
 * La quantité moyenne par commande, ramenée sur ce que l'article accepte :
 * une pièce au moins, ou au poids un multiple du pas qui atteint le minimum —
 * le serveur refuserait une moyenne de 437 g sur un pas de 100 g.
 */
function averageQuantityOf(stat: CustomerSkuStat, item: CatalogItemView | undefined): number {
  const average = stat.totalQuantity / Math.max(1, stat.orderCount);
  const step = item === undefined ? 1 : (saleStepOf(item) ?? 1);
  const first = item === undefined ? 1 : (firstSaleQuantityOf(item) ?? step);
  return Math.max(first, Math.round(average / step) * step);
}

function fromHabit(
  stat: CustomerSkuStat,
  item: CatalogItemView | undefined,
  prices: ShelfPriceIndex | null,
): ProposedLine {
  const orders = stat.orderCount > 1 ? `${stat.orderCount} commandes` : '1 commande';
  const terms = saleTermsOf(item);
  // Une ligne au poids se cumule en grammes : « 3,5 kg », pas « 3500 pcs ».
  const total =
    terms.saleUnit === 'weight'
      ? saleQuantityLabel(stat.totalQuantity, 'weight')
      : `${stat.totalQuantity} pcs`;
  const line: ProposedLine = {
    product: {
      id: stat.sku,
      name: stat.productName,
      // Un SKU retiré n'a plus de tarif : afficher le dernier facturé
      // annoncerait un prix qu'on ne tiendra pas. `outOfStock` fait rendre à la
      // rangée son état « indisponible » plutôt qu'un bouton d'ajout.
      ...(stat.stillAvailable ? { price: formatMillicents(stat.unitPriceMillicents) } : {}),
      outOfStock: !stat.stillAvailable,
      ...terms,
    },
    unitPriceMillicents: stat.unitPriceMillicents,
    hint: `${orders} · ${total} · ${formatCents(stat.totalCents)}`,
    // La quantité MOYENNE par commande, arrondie : reprendre le cumul de l'année
    // remplirait le panier de 480 croissants.
    quantity: averageQuantityOf(stat, item),
    available: stat.stillAvailable,
    priceSuffix: 'HT',
    // Verrouillé (réservé ailleurs, hors carte) n'est pas « retiré » : le dire.
    unavailableLabel:
      stat.lockedReason === undefined ? RETIRED_LABEL : lockedLabelOf(stat.lockedReason),
  };
  return stat.stillAvailable ? withShelfPricing(line, shelfPricingOf(prices, stat.sku)) : line;
}

/**
 * La quantité d'une commande reprise : la sienne ; au poids, relevée au
 * minimum d'aujourd'hui, que le serveur exige ; à la pièce, recalée sur le
 * multiple de commande du jour s'il y en a un (`plan-multiple-de-commande.md`).
 * Une pièce n'a pas de minimum pour l'équipe.
 */
function resumedQuantityOf(quantity: number, item: CatalogItemView | undefined): number {
  if (item === undefined) {
    return quantity;
  }
  if (item.saleUnit === 'weight') {
    return Math.max(quantity, firstSaleQuantityOf(item) ?? 0);
  }
  const multiple = pieceMultipleOf(item);
  return multiple === null ? quantity : settleSaleQuantity(quantity, undefined, multiple);
}

function fromOrderLine(
  line: OrderView['lines'][number],
  item: CatalogItemView | undefined,
  prices: ShelfPriceIndex | null,
): ProposedLine {
  const proposed: ProposedLine = {
    product: {
      id: line.sku,
      name: line.productName,
      price: formatMillicents(line.unitPriceMillicents),
      ...saleTermsOf(item),
      // L'unité figée sur la ligne fait foi, même si l'article a quitté le catalogue.
      ...(line.saleUnit === 'weight' ? { saleUnit: 'weight' as const, unit: '/ kg' } : {}),
    },
    unitPriceMillicents: line.unitPriceMillicents,
    hint: `×${saleQuantityLabel(line.quantity, line.saleUnit)}`,
    quantity: resumedQuantityOf(line.quantity, item),
    available: true,
    priceSuffix: 'HT',
    unavailableLabel: RETIRED_LABEL,
  };
  return withShelfAvailability(proposed, shelfPricingOf(prices, line.sku));
}
