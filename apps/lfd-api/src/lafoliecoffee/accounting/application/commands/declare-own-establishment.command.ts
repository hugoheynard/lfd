/**
 * Déclare une société cliente parmi nos établissements (plan
 * `prelevement-sepa.md` § 7 bis) — la seule porte du prélèvement d'essai.
 */
export class DeclareOwnEstablishmentCommand {
  constructor(
    readonly companyId: string,
    readonly staffUserId: string,
  ) {}
}
