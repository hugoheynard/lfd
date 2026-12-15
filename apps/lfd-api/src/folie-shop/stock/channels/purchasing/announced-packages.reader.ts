/** Des pièces d'un SKU dans un carton. */
export interface PackageContent {
  readonly sku: string;
  readonly pieces: number;
  /** L'article de commande, pour un carton de la liste de colisage ; `null` : le carton ne le dit pas. */
  readonly orderItemId: string | null;
}

/**
 * Un carton qu'un code désigne : `carton`, celui de la liste de colisage, qui
 * n'existe qu'en un exemplaire ; `pack`, un carton fournisseur, dont on peut
 * recevoir dix fois le même.
 */
export interface AnnouncedPackage {
  readonly kind: "carton" | "pack";
  readonly id: string;
  readonly contents: readonly PackageContent[];
}

/**
 * **Quels cartons ces codes désignent-ils dans ce conteneur ?**
 * (`plan-stock.md`, § 4.2, § 4.4 bis, § 6) Les numéros de la liste de
 * colisage en vigueur, et les codes-barres des cartons des fournisseurs qui
 * ont chargé ce conteneur. Déclaré par le stock, implémenté par les achats.
 */
export abstract class AnnouncedPackagesReader {
  /**
   * Un code inconnu n'a pas d'entrée ; un code peut en désigner plusieurs
   * (deux fournisseurs numérotent leurs cartons pareil), et l'appelant ne
   * choisit pas à sa place.
   */
  abstract packagesByCode(
    shipmentId: string,
    codes: readonly string[],
  ): Promise<ReadonlyMap<string, readonly AnnouncedPackage[]>>;
}
