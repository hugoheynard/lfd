import type { UnrecordedRetailSaleView } from "@lfd/backoffice-contracts";

/** L'état des ventes aux particuliers, pour l'écran de la comptabilité. */
export abstract class RetailSalesStateReader {
  /** La date de départ de chaque société qui en a posé une. */
  abstract startsOn(): Promise<ReadonlyMap<string, string>>;
  /** Les sociétés qui ont au moins une vente. */
  abstract entitiesWithSales(): Promise<ReadonlySet<string>>;
  /** Les sociétés qui ont au moins un fichier d'export comptable. */
  abstract entitiesWithLedgerExport(): Promise<ReadonlySet<string>>;
  /**
   * Les ventes à reprendre, les plus récentes d'abord. Celles d'avant la date
   * de départ n'en sont pas : le cabinet a pu les compter. Une société sans
   * date n'en montre aucune qui n'attende qu'elle.
   */
  abstract unrecorded(
    startsOn: ReadonlyMap<string, string>,
  ): Promise<readonly UnrecordedRetailSaleView[]>;
}
