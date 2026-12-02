/**
 * **Les comptes qui ont une mercuriale en vigueur**, lus au contexte des prix
 * qui la possède. Déclaré ici, étroit : la croissance ne demande que « qui en
 * a une », pas la grille.
 */
export abstract class LiveMercurialeCompanies {
  abstract at(at: Date): Promise<ReadonlySet<string>>;
}
