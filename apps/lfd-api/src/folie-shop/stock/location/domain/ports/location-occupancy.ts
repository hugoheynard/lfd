/**
 * Ce que le stock posé dit à un geste sur un emplacement : un agrégat ne voit
 * pas les soldes. Étroit (ISP) : l'archivage n'a besoin que de ça.
 */
export abstract class LocationOccupancy {
  /** Du physique ou du réservé à cet emplacement. */
  abstract holdsStock(locationId: string): Promise<boolean>;

  /**
   * Des pièces posées sur cette adresse, quel que soit l'emplacement à qui
   * elles sont : l'en-ligne range sur les adresses de son entrepôt.
   */
  abstract binHoldsStock(binId: string): Promise<boolean>;

  /** Les noms des emplacements actifs que cet entrepôt héberge. */
  abstract activeHostedNames(locationId: string): Promise<readonly string[]>;

  /** Les numéros des transferts préparés ou en route vers cet emplacement. */
  abstract incomingTransfers(locationId: string): Promise<readonly string[]>;

  /** Les SKU dont un contingent de précommande est ouvert ici. */
  abstract preorderedSkus(locationId: string): Promise<readonly string[]>;
}
