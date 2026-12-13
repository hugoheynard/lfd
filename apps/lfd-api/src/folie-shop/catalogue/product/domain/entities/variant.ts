/**
 * Où en est une déclinaison (`plan-catalogue.md`, § 5.7) :
 *
 * - `active` : vendable ;
 * - `discontinued` : arrêtée — plus vendable, toujours visible sur le
 *   produit ; elle garde sa combinaison et se réactive ;
 * - `deleted` : sortie des écrans, depuis l'arrêt seulement. La ligne reste,
 *   son SKU n'est jamais repris ; sa combinaison redevient libre.
 */
export const VARIANT_STATUSES = ["active", "discontinued", "deleted"] as const;
export type VariantStatus = (typeof VARIANT_STATUSES)[number];

/** Les trois valeurs facultatives qui distinguent une déclinaison (§ 9.3). */
export interface Combination {
  readonly sizeId: string | null;
  readonly colourId: string | null;
  readonly formatId: string | null;
}

/**
 * **Une déclinaison**, telle que le produit la tient : immuable, remplacée en
 * entier à chaque geste. Elle n'existe pas hors de son produit — c'est lui
 * qui refuse une combinaison en double ou l'arrêt de la déclinaison par défaut.
 */
export interface Variant extends Combination {
  readonly id: string;
  /** Assigné à la création, ne change plus : la commande et le stock le portent. */
  readonly sku: string;
  /** Le rang de création dans le produit, à partir de 1 ; il entre dans le SKU. */
  readonly sequence: number;
  /** TTC en centimes ; `null` : pas encore de prix (exigé à la publication, § 5.6). */
  readonly priceCents: number | null;
  readonly status: VariantStatus;
}

/**
 * La clé de comparaison d'une combinaison : `taille/couleur/format`, `-` pour
 * un axe vide. C'est aussi la forme que la base range et vérifie
 * (`variant_combination_key_derived`) : les deux ne peuvent pas diverger sans
 * qu'une écriture échoue.
 */
export function combinationKey(combination: Combination): string {
  const part = (value: string | null): string => value ?? "-";
  return `${part(combination.sizeId)}/${part(combination.colourId)}/${part(combination.formatId)}`;
}
