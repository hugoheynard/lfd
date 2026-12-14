import type {
  FolieShopListedStatus,
  FolieShopLocalizedInput,
  FolieShopLocalizedText,
} from "./catalogue-text.js";
import type { FolieShopProductStatus } from "./product.js";

/**
 * Les collections de la Folie Shop — la mise en avant, dans l'ordre que
 * l'équipe choisit — telles que les routes `/folie-shop/admin/collections`
 * les rendent et les reçoivent (`documentation/folie-shop/plan-catalogue.md`,
 * § 5.11).
 *
 * Les instants sont des chaînes ISO 8601 : ce qui passe sur le fil est du
 * JSON, jamais un `Date`.
 */

/** La fenêtre d'affichage ; `null` laisse le bord ouvert. */
export interface FolieShopCollectionSchedule {
  readonly startsAt: string | null;
  readonly endsAt: string | null;
}

/** Ce que la liste et la fiche disent toutes deux d'une collection. */
interface FolieShopCollectionBase {
  readonly id: string;
  readonly name: FolieShopLocalizedText;
  readonly slug: string;
  readonly schedule: FolieShopCollectionSchedule;
  /** Une URL de la médiathèque ; `null` : sans couverture. */
  readonly coverUrl: string | null;
  readonly status: FolieShopListedStatus;
}

/** Une ligne de la liste des collections. */
export interface FolieShopCollectionSummaryView extends FolieShopCollectionBase {
  /** Ses produits non supprimés. */
  readonly productCount: number;
}

/** Un produit de la collection, à sa place : archivé compris, supprimé jamais. */
export interface FolieShopCollectionProductView {
  readonly productId: string;
  readonly name: FolieShopLocalizedText;
  readonly status: FolieShopProductStatus;
}

/** Une collection telle que l'écran d'administration la lit. */
export interface FolieShopCollectionView extends FolieShopCollectionBase {
  readonly formerSlugs: readonly string[];
  readonly seo: {
    readonly title: FolieShopLocalizedText | null;
    readonly description: FolieShopLocalizedText | null;
  };
  /** Dans l'ordre choisi par l'équipe. */
  readonly products: readonly FolieShopCollectionProductView[];
}

/** `POST /folie-shop/admin/collections`, sous la clé d'intention du geste. */
export interface DeclareFolieShopCollectionPayload {
  readonly name: FolieShopLocalizedInput;
  readonly slug: string;
}

/** `PATCH …/:id/schedule` : deux instants ISO 8601 ; `null` laisse le bord ouvert. */
export type ScheduleFolieShopCollectionPayload = FolieShopCollectionSchedule;

/** `PATCH …/:id/cover` : `null` retire la couverture. */
export interface SetFolieShopCollectionCoverPayload {
  readonly url: string | null;
}

/** `PATCH …/:id/seo` : `null` efface le texte. */
export interface SetFolieShopCollectionSeoPayload {
  readonly title: FolieShopLocalizedInput | null;
  readonly description: FolieShopLocalizedInput | null;
}

/** `POST …/:id/products` : `position` absente, en dernier. */
export interface AddFolieShopCollectionProductPayload {
  readonly productId: string;
  readonly position?: number;
}

/** `PATCH …/:id/products/order` : une permutation exacte des produits de la collection. */
export interface ReorderFolieShopCollectionProductsPayload {
  readonly productIds: readonly string[];
}
