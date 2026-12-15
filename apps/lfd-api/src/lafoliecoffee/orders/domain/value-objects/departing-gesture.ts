/** La forme d'un geste commercial : offert, un pourcentage de baisse, un prix consenti. */
export type DepartingGestureMode = "offered" | "percent" | "unit_price";

/**
 * **Un geste commercial posé sur une partie de ce qui est parti**
 * (`plan-geste-sur-le-bon.md`, § 2.1) : N articles d'une ligne, au prix du
 * geste. Il change un prix, jamais une quantité — ses articles comptent dans
 * le livré. Les deux prix sont FIGÉS quand il est posé : recomposer le bon ne
 * retarife jamais.
 */
export interface DepartingGesture {
  /** 1, 2… — l'ordre des gestes d'un bon, celui de leurs lignes sur le papier. */
  readonly rank: number;
  readonly sku: string;
  /** Des pièces ; des GRAMMES pour un article au poids. */
  readonly quantity: number;
  readonly mode: DepartingGestureMode;
  /** Points de base d'un `percent`, millicentimes d'un `unit_price` ; `null` pour `offered`. */
  readonly value: number | null;
  /** Le motif et son texte : des mots de l'équipe, jamais imprimés pour le client. */
  readonly reasonCode: string;
  readonly reasonNote: string;
  /** Le prix de la ligne de commande, avant le geste. */
  readonly chainUnitMillicents: number;
  /** Le prix que le client paie pour ces articles. */
  readonly unitPriceMillicents: number;
}
