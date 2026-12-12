/**
 * Dupliquer un devis en un brouillon neuf — le geste de sortie d'un devis
 * envoyé, expiré, refusé ou facturé. Rend l'identifiant du brouillon.
 */
export class DuplicateManualQuoteCommand {
  constructor(
    readonly quoteId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
