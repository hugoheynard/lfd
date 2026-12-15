import type { Shipment } from "../entities/shipment.js";

/** Le port d'**écriture** du conteneur : il rend l'agrégat, lignes comprises, et le reprend en entier. */
export abstract class ShipmentRepository {
  /** Verrouille le conteneur jusqu'à la fin de l'unité de travail du geste. */
  abstract load(id: string): Promise<Shipment | null>;

  abstract save(shipment: Shipment): Promise<void>;
}
