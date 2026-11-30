/**
 * L'enseigne des payeurs, par identifiant — ce que la liste des clôtures met
 * en gras au-dessus de la raison sociale. Port étroit : la vue des clôtures
 * le lit seule ; la raison sociale, elle, vient du calcul de la facture.
 */
export abstract class PayerTradeNamesReader {
  /** Sans enseigne déclarée, ou société inconnue : absente de la carte. */
  abstract tradeNamesOf(companyIds: readonly string[]): Promise<ReadonlyMap<string, string>>;

  /**
   * L'enseigne (`null` sans) et la raison sociale de chaque société citée —
   * les sous-comptes dont les bons tombent dans la facture de leur
   * principal. Inconnue : absente de la carte.
   */
  abstract namesOf(
    companyIds: readonly string[],
  ): Promise<
    ReadonlyMap<string, { readonly tradeName: string | null; readonly legalName: string }>
  >;
}
