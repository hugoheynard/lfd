/**
 * Qui gère quelle société dans Folie Event, tel que les routes
 * `/folie-event/admin/company-access` et `/folie-event/admin/companies` le
 * rendent (`documentation/folie-event/plan-e1.md`, § 6).
 *
 * Ici et non dans un paquet de contrats : aucun écran ne les lit encore. Ils y
 * iront avec le premier (lot E1.7).
 */

/** Une société qui peut tenir des événements. Archivée : se consulte, ne se choisit plus. */
export interface CompanyView {
  readonly id: string;
  readonly name: string;
  readonly archived: boolean;
}

/** Une personne de l'équipe, et les sociétés qu'elle gère. */
export interface CompanyManagerView {
  readonly staffUserId: string;
  /** `null` : la fiche a disparu de l'annuaire, ou ne porte pas de nom. */
  readonly name: string | null;
  /**
   * Tient-elle le droit « Programme » ? Sans lui, ses sociétés ne lui ouvrent
   * rien : l'écran le dit plutôt que de laisser croire à un accès.
   */
  readonly holdsProgramme: boolean;
  readonly companyIds: readonly string[];
}

/** `GET /folie-event/admin/company-access`. */
export interface CompanyAccessView {
  readonly companies: readonly CompanyView[];
  readonly managers: readonly CompanyManagerView[];
}
