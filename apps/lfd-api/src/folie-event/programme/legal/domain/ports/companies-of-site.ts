/**
 * **Les sociétés du site des billets** : celles que quelqu'un gère dans Folie Events. Un
 * texte du site les engage toutes.
 */
export abstract class CompaniesOfSite {
  abstract ids(): Promise<readonly string[]>;
}
