/**
 * **Le numéro d'un retour au fournisseur** (`plan-stock.md`, § 4.8),
 * `RF-<année>-<numéro>` : il sort des suites que le stock tient pour ses
 * inventaires et ses pertes. Il ne revient jamais en arrière : un brouillon
 * abandonné laisse un trou.
 */
export abstract class SupplierReturnReferences {
  /** @param at l'instant du geste ; l'année est celle de Paris. */
  abstract next(at: Date): Promise<string>;
}
