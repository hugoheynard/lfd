/**
 * **Le compte d'un sujet, lu sur ses lignes de paiement** — relire, libeller,
 * adopter ou servir la clé publique d'un paiement déjà rattaché suit le compte
 * SUR LA LIGNE, jamais un défaut par type : un sujet qui a nommé son compte
 * (une commande Folie Event) n'a pas de défaut.
 *
 * Port de lecture, à part du dépôt des paiements (ISP) : ses lecteurs n'écrivent
 * rien.
 */
export abstract class SubjectCardAccountsReader {
  /** Le compte de la ligne de ce sujet qui porte cette intention, ou `null`. */
  abstract ofIntent(
    subjectType: string,
    subjectId: string,
    providerRef: string,
  ): Promise<string | null>;

  /** Le compte de la ligne la plus récente de ce sujet, ou `null` s'il n'en a aucune. */
  abstract latestOf(subjectType: string, subjectId: string): Promise<string | null>;
}
