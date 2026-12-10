/** Le compte qui porte un SIRET, nommé pour le personnel. */
export interface SiretHolder {
  readonly reference: string;
  readonly name: string;
}

/**
 * **Qui porte ce SIRET parmi les comptes non supprimés ?** — lu par la
 * restauration, qui ne rend pas à un compte supprimé un SIRET repris depuis.
 *
 * Port de lecture à part de `CompanyRepository` (ISP) : la restauration a besoin
 * de NOMMER l'autre compte dans son refus, pas seulement de savoir qu'il existe.
 */
export abstract class SiretHolderReader {
  /**
   * Le compte non supprimé, autre que `exceptCompanyId`, qui porte `siret`
   * (14 chiffres) ; `null` s'il n'y en a pas.
   */
  abstract activeHolderOtherThan(
    siret: string,
    exceptCompanyId: string,
  ): Promise<SiretHolder | null>;
}
