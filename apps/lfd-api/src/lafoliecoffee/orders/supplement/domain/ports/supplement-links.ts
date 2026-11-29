import type { SupplementLink } from "../entities/supplement-link.js";

/**
 * Port d'**écriture** du lien d'un complément à son origine
 * (`order_supplement`). Dans l'unité de travail du geste, après la commande :
 * la clé étrangère l'impose.
 */
export abstract class SupplementLinks {
  abstract add(link: SupplementLink): Promise<void>;
}
