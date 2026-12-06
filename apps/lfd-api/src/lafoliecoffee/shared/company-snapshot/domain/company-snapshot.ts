/** Le statut d'une société, tel que la base le range. */
export type CompanySnapshotStatus =
  "pending" | "active" | "suspended" | "terminated" | "counter_opened";

/**
 * **Une société, lue une fois et gardée** — les colonnes que la plupart des
 * lecteurs veulent d'une société par son identifiant, et elles seules.
 *
 * Les dates n'y sont pas : un `Date` gardé en mémoire et partagé entre
 * requêtes pourrait être modifié par un appelant. Ce qui sert, c'est leur
 * présence (`archived`, `directDebitBlocked`).
 */
export interface CompanySnapshot {
  readonly id: string;
  readonly status: CompanySnapshotStatus;
  readonly archived: boolean;
  readonly parentCompanyId: string | null;
  readonly grantedTerms: readonly string[];
  readonly directDebitBlocked: boolean;
  readonly formeJuridique: string;
  readonly raisonSociale: string;
  readonly enseigne: string;
  readonly siren: string;
  /** La référence client, unique. */
  readonly reference: string;
  readonly preferredPickupAddressId: string | null;
}

/**
 * **La société par son identifiant**, gardée sous l'estampille du sujet
 * `companies` (plan `documentation/caching-usage/plan-la-societe-en-memoire.md`).
 *
 * Une société modifiée est vue à la requête suivante, et par la requête qui
 * l'a modifiée dès son écriture ; dans une transaction, rien n'est servi de
 * la mémoire. Ce port ne filtre rien : un lecteur qui refuse sur le statut ou
 * l'archivage le fait sur la société rendue, comme avant sur la ligne lue.
 */
export abstract class CompanySnapshots {
  /** La société, ou `null` si aucune ne porte cet identifiant. */
  abstract of(companyId: string): Promise<CompanySnapshot | null>;

  /**
   * Plusieurs sociétés en une fois : celles qui sont en mémoire, servies, et
   * toutes les autres en UNE lecture, même à froid. Une société inconnue est
   * absente de la carte. Pour une liste — les payeurs d'une clôture —, là où
   * `of` en boucle relirait la base une société à la fois.
   */
  abstract ofMany(companyIds: readonly string[]): Promise<ReadonlyMap<string, CompanySnapshot>>;
}
