/** Des pièces d'un article à une adresse, qui repartent chez le fournisseur. */
export interface ReturnedPieces {
  readonly sku: string;
  readonly pieces: number;
  readonly locationId: string;
  readonly binId: string;
}

/** Ce que le fournisseur rend, dans la devise de son avoir. */
export interface ReturnCredit {
  readonly amountMinor: number;
  /** Le nombre de chiffres de l'unité mineure (ISO 4217). */
  readonly currencyExponent: number;
  /** Combien d'unités de la devise valent un euro, comme la banque l'affiche ; `null` pour l'euro. */
  readonly perEuro: string | null;
}

/** L'avoir converti en euros, au taux figé. */
export interface ReturnSettlement {
  readonly perEuroMicros: bigint;
  readonly creditMillicents: bigint;
}

/**
 * **Le comptoir du stock pour un retour au fournisseur** (`plan-stock.md`,
 * § 4.8), que le stock publie et implémente : les pièces sortent au coût
 * moyen, puis ce que l'avoir ne rend pas devient un écart de coût.
 *
 * À appeler dans l'unité de travail du geste, APRÈS le verrou du retour ;
 * l'appelant tient que chaque geste n'a lieu qu'une fois.
 */
export abstract class SupplierReturnDesk {
  /**
   * Fait sortir les pièces, et rend la valeur sortie de chaque ligne, dans
   * leur ordre, en millicentimes. Une pièce promise, ou déjà dans le carton
   * d'un transfert, ne part pas : le refus nomme l'article et ce qui est libre.
   *
   * @param lines un article une seule fois par adresse.
   */
  abstract ship(returnId: string, lines: readonly ReturnedPieces[]): Promise<readonly bigint[]>;

  /** Compare l'avoir à la valeur sortie, et écrit la différence en écarts. */
  abstract settleWithCredit(returnId: string, credit: ReturnCredit): Promise<ReturnSettlement>;

  /** Le fournisseur ne rend rien : toute la valeur sortie devient un écart. */
  abstract settleWithoutCredit(returnId: string): Promise<void>;
}
