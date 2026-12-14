import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import type { ListedReferenceStatus } from "../../../shared/domain/reference-status.js";
import type { ListedProductStatus } from "../../../product/domain/entities/product-snapshot.js";

/** Ce que la liste et la fiche disent toutes deux d'une collection. */
interface CollectionBase {
  readonly id: string;
  readonly name: LocalizedText;
  readonly slug: string;
  readonly schedule: { readonly startsAt: Date | null; readonly endsAt: Date | null };
  readonly coverUrl: string | null;
  readonly status: ListedReferenceStatus;
}

/** Une ligne de la liste des collections. */
export interface CollectionSummaryView extends CollectionBase {
  /** Ses produits non supprimés. */
  readonly productCount: number;
}

/** Un produit de la collection, à sa place : archivé compris, supprimé jamais. */
export interface CollectionProductView {
  readonly productId: string;
  readonly name: LocalizedText;
  readonly status: ListedProductStatus;
}

/** Une collection telle que l'écran d'administration la lit. */
export interface CollectionView extends CollectionBase {
  readonly formerSlugs: readonly string[];
  readonly seo: {
    readonly title: LocalizedText | null;
    readonly description: LocalizedText | null;
  };
  /** Dans l'ordre choisi par l'équipe. */
  readonly products: readonly CollectionProductView[];
}

/**
 * Le port de **lecture** des collections, distinct du dépôt (ISP). Les
 * collections supprimées n'y paraissent pas, ni les produits supprimés.
 */
export abstract class CollectionReader {
  /** Les collections d'un onglet, par nom français. */
  abstract list(status: ListedReferenceStatus): Promise<readonly CollectionSummaryView[]>;

  /** Une collection non supprimée, ou `null`. */
  abstract one(id: string): Promise<CollectionView | null>;
}
