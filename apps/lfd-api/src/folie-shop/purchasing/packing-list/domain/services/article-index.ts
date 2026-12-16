import { loadableOf, type ShippableItem } from "../../../shipment/domain/ports/shippable-items.js";
import type { PackingListRow } from "./read-packing-list.js";

/** Ce que le catalogue sait d'un article commandé, pour le reconnaître dans la liste. */
export interface ArticleIdentity {
  readonly sku: string;
  readonly gtin: string | null;
  readonly supplierReference: string | null;
  readonly sizeCode: string | null;
  /** La couleur dans chaque langue du catalogue ; vide : pas de couleur. */
  readonly colourNames: readonly string[];
}

const GTIN_SHAPE = /^\d{8}$|^\d{12,14}$/;
/** Un code lu d'un fichier a pu perdre ses zéros de tête, qu'un tableur ne garde pas. */
const READ_CODE_SHAPE = /^\d{1,14}$/;
const GTIN_KEY_LENGTH = 14;

/**
 * Les articles qu'un fournisseur peut mettre dans le conteneur, retrouvés par
 * leur SKU, leur code-barres ou leur référence avec taille et couleur
 * (`plan-stock.md`, § 4.4 bis), sans égard à la casse.
 */
export class ArticleIndex {
  private readonly skus: ReadonlyMap<string, string>;

  constructor(
    private readonly articles: readonly ArticleIdentity[],
    private readonly items: readonly ShippableItem[],
  ) {
    this.skus = new Map(items.map((item) => [folded(item.sku), item.sku]));
  }

  /** Les SKU que la ligne peut désigner : un seul la rattache, aucun ou plusieurs non. */
  skusOf(row: PackingListRow): readonly string[] {
    const byCode = this.skusOfCode(row.code);
    return byCode.length > 0 ? byCode : this.byReference(row);
  }

  bySku(sku: string): string | null {
    return this.skus.get(folded(sku)) ?? null;
  }

  /**
   * Les articles de commande de ce SKU, et ce que le conteneur peut en emporter.
   * Les commandes soldées d'abord : ses pièces y sont déjà, et une fois retirées
   * elles n'y reviendraient plus. Puis la commande passée la première.
   */
  itemsOf(sku: string): readonly { readonly item: ShippableItem; readonly remaining: number }[] {
    const same = this.items.filter((item) => item.sku === sku);
    return [
      ...same.filter((item) => item.orderStatus !== "placed"),
      ...same.filter((item) => item.orderStatus === "placed"),
    ].map((item) => ({ item, remaining: loadableOf(item) }));
  }

  /** Les SKU que ce code désigne à lui seul : notre référence, ou un code-barres. */
  skusOfCode(code: string): readonly string[] {
    if (code === "") {
      return [];
    }
    const sku = this.bySku(code);
    if (sku !== null) {
      return [sku];
    }
    const key = READ_CODE_SHAPE.test(code) ? padded(code) : null;
    return key === null
      ? []
      : this.articles
          .filter((article) => article.gtin !== null && gtinKey(article.gtin) === key)
          .map((article) => article.sku);
  }

  private byReference(row: PackingListRow): readonly string[] {
    if (row.supplierReference === "") {
      return [];
    }
    return this.articles
      .filter(
        (article) =>
          same(article.supplierReference, row.supplierReference) &&
          (row.size === "" || same(article.sizeCode, row.size)) &&
          (row.colour === "" || article.colourNames.some((name) => same(name, row.colour))),
      )
      .map((article) => article.sku);
  }
}

/** Un UPC-A à 12 chiffres et l'EAN-13 du même article donnent la même clé, comme au catalogue. */
function gtinKey(code: string): string | null {
  return GTIN_SHAPE.test(code) ? padded(code) : null;
}

function padded(code: string): string {
  return code.padStart(GTIN_KEY_LENGTH, "0");
}

function same(known: string | null, read: string): boolean {
  return known !== null && folded(known) === folded(read);
}

function folded(value: string): string {
  return value.trim().toLocaleLowerCase("fr");
}
