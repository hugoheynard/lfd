import type { LocalizedText } from "../shared/domain/localized-text.js";

/**
 * Ce que la commande copie d'une déclinaison au moment de la vente : elle le
 * garde en snapshot, et un prix ou un nom changé ensuite ne la réécrit pas.
 */
export interface VariantSnapshot {
  readonly sku: string;
  readonly variantId: string;
  readonly productId: string;
  readonly productName: LocalizedText;
  readonly sizeCode: string | null;
  readonly colourName: LocalizedText | null;
  readonly formatLabel: LocalizedText | null;
  /** TTC, en centimes ; `null` : pas encore de prix. */
  readonly priceCents: number | null;
  /** Le taux unique du catalogue, en points de base (`FOLIE_SHOP_VAT_RATE`, § 9.1). */
  readonly vatRateBasisPoints: number;
  /** Le colis que l'expédition prendra (le sien, sinon celui de sa catégorie) ; `null` : aucun. */
  readonly parcel: {
    readonly weightGrams: number;
    readonly lengthMm: number;
    readonly widthMm: number;
    readonly heightMm: number;
  } | null;
  readonly gtin: string | null;
}

/**
 * **Le snapshot de déclinaisons, par lot de SKU** (`plan-catalogue.md`, § 6),
 * pour la commande. Les déclinaisons arrêtées comprises — une commande peut
 * relire ce qu'elle a vendu —, jamais les supprimées. Un nombre de requêtes
 * fixe, quel que soit le lot.
 */
export abstract class VariantSnapshotReader {
  /** Un SKU inconnu ou supprimé n'a pas d'entrée. */
  abstract snapshotsOf(skus: readonly string[]): Promise<ReadonlyMap<string, VariantSnapshot>>;
}
