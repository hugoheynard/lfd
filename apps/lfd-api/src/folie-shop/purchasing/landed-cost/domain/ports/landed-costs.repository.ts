import type { LandedCosts } from "../entities/landed-costs.js";

/** Le port d'**écriture** des frais d'un conteneur : il les rend tous, retirés compris. */
export abstract class LandedCostsRepository {
  /**
   * Verrouille le conteneur jusqu'à la fin de l'unité de travail : un frais
   * et la fin du conteneur ne se croisent pas. `null` : pas de conteneur.
   */
  abstract load(shipmentId: string): Promise<LandedCosts | null>;

  abstract save(costs: LandedCosts): Promise<void>;
}
