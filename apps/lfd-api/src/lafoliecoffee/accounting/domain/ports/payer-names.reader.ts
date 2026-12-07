/** Les deux noms d'une société : celui qu'on reconnaît et celui qu'on facture. */
export interface PayerNames {
  /** L'enseigne ; `""` quand la fiche n'en porte pas. */
  readonly tradeName: string;
  readonly legalName: string;
}

/**
 * **Les noms d'aujourd'hui des payeurs** — la table des factures d'une clôture
 * (`plan-page-procedure-de-prelevement.md`, § 13) écrit l'enseigne en tête et
 * la raison sociale dessous. Une requête pour tous. Une société archivée est
 * lue aussi : ses factures restent à montrer.
 */
export abstract class PayerNamesReader {
  /** Les sociétés introuvables manquent de la réponse. */
  abstract ofCompanies(companyIds: readonly string[]): Promise<ReadonlyMap<string, PayerNames>>;
}
