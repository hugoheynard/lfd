/**
 * **Le prix de référence, par lot de SKU** (`plan-catalogue.md`, § 5.10) :
 * le plus bas pratiqué pendant les 30 jours qui précèdent `at`
 * (`lowestPriceOver`). Pour la promotion, qui barre un prix ; le catalogue
 * ne barre rien lui-même. Une requête pour tout le lot.
 */
export abstract class ReferencePriceReader {
  /**
   * Un prix par SKU connu (`null` : aucun prix posé pendant la fenêtre) ; un
   * SKU inconnu n'a pas d'entrée.
   */
  abstract lowestBefore(
    skus: readonly string[],
    at: Date,
  ): Promise<ReadonlyMap<string, number | null>>;
}
