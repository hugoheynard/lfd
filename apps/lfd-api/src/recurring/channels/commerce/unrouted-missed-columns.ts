/** **Une commande planifiée manquée faute de mode et d'heure**, à reprendre par l'équipe. */
export interface UnroutedMissedColumn {
  readonly columnId: string;
  /** La société de la colonne (un site est une société) : celle du brouillon et de la commande. */
  readonly companyId: string;
  /** Celui qui a écrit la colonne en dernier : l'acheteur de la commande reprise. */
  readonly buyerUserId: string;
  /** Le jour servi, `AAAA-MM-JJ`. */
  readonly serviceDay: string;
  /** Des pièces, ou des grammes pour un article au poids — comme la colonne les porte. */
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
}

/**
 * **« Quelles commandes planifiées l'équipe a-t-elle à reprendre ? »** — la
 * lecture que le planificateur publie pour le back-office du commerce,
 * déclarée et implémentée par lui
 * (`documentation/commandes/planificateur/plan-reprise-commande-sans-creneau.md`, § 3.1).
 *
 * Une colonne s'y trouve quand elle est manquée parce que le client n'a
 * jamais choisi son mode ni son heure, qu'aucune commande ne la solde encore,
 * et que son jour n'est pas passé : après le jour de service, elle reste
 * manquée et ne se reprend plus. Le commerce ne lit pas la table.
 */
export abstract class UnroutedMissedColumns {
  /**
   * Les colonnes à reprendre servies à partir de `from` (`AAAA-MM-JJ`, compris),
   * toutes sociétés confondues, par jour puis identifiant croissants, au plus
   * `limit`.
   */
  abstract upcoming(from: string, limit: number): Promise<readonly UnroutedMissedColumn[]>;

  /** Cette colonne, si elle est à reprendre et servie à partir de `from` ; `null` sinon. */
  abstract one(columnId: string, from: string): Promise<UnroutedMissedColumn | null>;
}
