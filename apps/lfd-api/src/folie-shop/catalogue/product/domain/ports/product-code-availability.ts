/**
 * Le port de lecture qui sert la racine : « cette racine est-elle déjà
 * portée par un produit, supprimés compris ? ».
 */
export abstract class ProductCodeAvailability {
  abstract isTaken(code: string): Promise<boolean>;
}
