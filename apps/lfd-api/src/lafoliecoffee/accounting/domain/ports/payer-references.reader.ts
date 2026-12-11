/**
 * Les **références lisibles** des payeurs (`C-9P2X4B`), archivés compris : le
 * cabinet et l'équipe s'en servent pour distinguer deux homonymes.
 */
export abstract class PayerReferencesReader {
  /** Les sociétés introuvables manquent de la réponse. */
  abstract ofCompanies(companyIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
