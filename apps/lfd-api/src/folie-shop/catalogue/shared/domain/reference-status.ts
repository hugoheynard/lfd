/**
 * Où en est un élément du référentiel (grille de tailles, couleur) — la
 * grammaire du § 5.7 du plan, sans l'étape « en ligne ».
 *
 * - `active` : proposé à la saisie des déclinaisons ;
 * - `archived` : plus proposé ; les déclinaisons existantes le gardent, et il
 *   se consulte dans l'onglet « Archivées » ;
 * - `deleted` : sorti de tous les écrans, seul le journal le garde. On n'y
 *   arrive que depuis l'archive, et la ligne reste en base.
 */
export const REFERENCE_STATUSES = ["active", "archived", "deleted"] as const;
export type ReferenceStatus = (typeof REFERENCE_STATUSES)[number];

/** Ce qu'un écran liste : jamais les supprimés. */
export type ListedReferenceStatus = Exclude<ReferenceStatus, "deleted">;

export function isReferenceStatus(value: string): value is ReferenceStatus {
  return (REFERENCE_STATUSES as readonly string[]).includes(value);
}
