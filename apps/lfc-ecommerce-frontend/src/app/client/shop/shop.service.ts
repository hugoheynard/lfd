import { searchProducts, type ProductSearchKeys } from '@lfd/b2b-ui/search';
import type { ShopItemView } from '@lfd/contracts';
import { computed, inject, Injectable } from '@angular/core';

import { ClientCopyService, fill } from '../copy/client-copy.service';
import { ShopCatalogue } from './shop-catalogue.store';
import { ShopStore } from './shop.store';
import { ClientLocale } from '../client-locale.service';
import { operationKeyOf, operationText } from './operations';
import { ShopFavorites } from './shop-favorites.store';
import { ALL_SHELVES, FAVORITES_SHELF, FEATURED_SHELF } from './shelves';
import { inSubtree, shelfTreeOf } from '@lfd/b2b-ui/catalog';

/**
 * Où la recherche de la boutique lit : le nom et la ligne de vitrine. Pas la
 * référence, que l'écran ne montre pas : une pièce trouvée par elle semblerait
 * venir de nulle part.
 */
const SHOP_SEARCH: ProductSearchKeys<ShopItemView> = {
  nameOf: (item) => item.name,
  skuOf: () => [],
  extraOf: (item) => item.note ?? '',
};

/**
 * **Ce que la boutique montre**, et pourquoi.
 *
 * Les règles vivent ici ; l'état est dans {@link ShopStore}, que ce service est
 * seul à faire bouger. Trois d'entre elles, et aucune n'est évidente :
 *
 * 1. **La recherche TRAVERSE les rayons.** « pain » sort le pain de campagne, la
 *    baguette ET le pain au chocolat, parce que le client ne sait pas dans quel
 *    rayon on a rangé quoi. Un rayon filtré pendant une recherche cacherait donc
 *    la moitié des réponses ;
 * 2. **une seule des deux questions peut gagner.** Chercher ignore le rayon, et
 *    choisir un rayon OUBLIE le terme — pas seulement le filtre. Laisser le
 *    terme dans le champ au-dessus d'une grille qui ne l'honore plus est le
 *    genre d'écran dont on ne sait pas dire ce qu'il montre ;
 * 3. **le titre dit laquelle a gagné.** « Résultats pour “pain” » ou le nom du
 *    rayon : c'est la seule chose à l'écran qui explique la grille.
 */
@Injectable()
export class Shop {
  private readonly store = inject(ShopStore);
  private readonly catalogue = inject(ShopCatalogue);
  private readonly t = inject(ClientCopyService).t;
  private readonly locale = inject(ClientLocale);
  private readonly favorites = inject(ShopFavorites);

  /** Le terme cherché — écrit directement par le champ, qui en est la vue. */
  readonly query = this.store.query;

  /**
   * Le terme **rogné** — la seule définition de « chercher quelque chose ».
   *
   * Elle est unique parce qu'elle était triple, et qu'une des trois divergeait :
   * le filtrage et le titre rognaient, l'allumage du rail non. Trois espaces
   * éteignaient donc toutes les pastilles au-dessus d'une grille qui montrait
   * toujours son rayon. Personne ne l'aurait vu tant que les trois vivaient dans
   * des expressions séparées d'un gabarit.
   */
  private readonly term = computed(() => this.store.query().trim());

  /** Les pièces à montrer : celles du terme s'il y en a un, celles du rayon sinon. */
  readonly products = computed(() => {
    const items = this.catalogue.items();
    if (this.term().trim() !== '') {
      return searchProducts(items, this.term(), SHOP_SEARCH);
    }
    const shelf = this.store.shelf();
    if (shelf === ALL_SHELVES) {
      return items;
    }
    if (shelf === FEATURED_SHELF) {
      return items.filter((item) => item.isFeatured);
    }
    if (shelf === FAVORITES_SHELF) {
      const favorites = this.favorites.skus();
      return items.filter((item) => favorites.has(item.sku));
    }
    const operationKey = operationKeyOf(shelf);
    if (operationKey !== null) {
      // Le rayon d'une opération suit l'ordre du référentiel, pas celui des
      // familles ; chaque pièce reste celle du catalogue, prix et fiche compris.
      const skus = this.catalogue.operationOf(operationKey)?.skus ?? [];
      return skus.flatMap((sku) => this.catalogue.itemOf(sku) ?? []);
    }
    // Une famille montre son SOUS-ARBRE : choisir « Pâtisseries » sort ses
    // tartes et ses entremets. Sur un catalogue plat, c'est le rayon seul.
    const tree = this.shelfTree();
    return items.filter((item) => item.shelfId === shelf || inSubtree(tree, item.shelfId, shelf));
  });

  /** L'arbre des familles servies — `parentId` du serveur, à plat sans imbrication. */
  private readonly shelfTree = computed(() =>
    shelfTreeOf(this.catalogue.shelves().map((shelf) => ({ ...shelf, label: shelf.name }))),
  );

  /**
   * L'opération dont le rayon est ouvert, quand elle porte son encart
   * (`announceFrom` présent : opérations tenues au commerce) ; `null` pendant
   * une recherche, qui traverse les rayons, et pour une famille.
   */
  readonly operationNotice = computed(() => {
    if (this.term() !== '') {
      return null;
    }
    const operationKey = operationKeyOf(this.store.shelf());
    const operation = operationKey === null ? null : this.catalogue.operationOf(operationKey);
    return operation?.announceFrom === undefined ? null : operation;
  });

  /** Le titre de la grille : le rayon, ou ce qu'on vient de chercher. */
  readonly heading = computed(() => {
    const c = this.t().shop;
    const query = this.term();
    if (query !== '') {
      return fill(c.resultsFor, { query });
    }
    return this.shelfTitle(this.store.shelf(), c.allShelvesTitle);
  });

  /**
   * Le rayon à ALLUMER dans le rail, ou `null`.
   *
   * `null` pendant une recherche : elle traverse les rayons, donc aucune
   * pastille n'est juste. C'est ici que ça se décide et pas dans le rail — lui
   * n'a pas à connaître le terme cherché.
   */
  readonly activeShelf = computed(() => (this.term() === '' ? this.store.shelf() : null));

  /** Le rayon dont la bannière et la feuille racontent l'histoire. */
  readonly shelf = this.store.shelf.asReadonly();

  /** Choisir un rayon oublie le terme : les deux répondent à la même question. */
  browse(shelfId: string): void {
    this.store.shelf.set(shelfId);
    this.store.query.set('');
  }

  private shelfTitle(shelf: string, fallback: string): string {
    if (shelf === FEATURED_SHELF) {
      return this.t().product.bestSeller;
    }
    if (shelf === FAVORITES_SHELF) {
      return this.t().shop.favoritesShelf;
    }
    const operationKey = operationKeyOf(shelf);
    if (operationKey !== null) {
      const operation = this.catalogue.operationOf(operationKey);
      return operation === null ? fallback : operationText(operation.name, this.locale.current());
    }
    return shelf === ALL_SHELVES
      ? fallback
      : (this.catalogue.shelves().find((entry) => entry.id === shelf)?.name ?? fallback);
  }
}
