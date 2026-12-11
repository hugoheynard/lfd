/** Les sociétés dont le code NAF reste à trouver. */
export abstract class CompaniesWithoutNafReader {
  /**
   * Leurs identifiants, dans un ordre stable : un SIRET connu, pas de code NAF,
   * et un compte qui n'est pas supprimé.
   */
  abstract ids(): Promise<readonly string[]>;
}
