/**
 * Annuler un contact noté par erreur — acte **staff**, autorisé en amont par
 * `AdminAuthGuard`. L'auteur est l'acteur de la requête, lu par le journal.
 */
export class WithdrawCompanyContactCommand {
  constructor(
    readonly companyId: string,
    /** Le fait `company.contacted` à annuler. */
    readonly contactId: string,
  ) {}
}
