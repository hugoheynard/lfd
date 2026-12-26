import type { OrderClientele } from "@lfd/contracts";

import type { OrderGiftValue } from "../../../orders/domain/value-objects/gift-line.js";

/** L'acheteur pour qui une pièce offerte se chiffre. */
export interface GiftedBuyer {
  /** La société qui commande ; `null` : un particulier. */
  readonly companyId: string | null;
  readonly clientele: OrderClientele;
}

/**
 * **Ce qu'une pièce offerte aurait coûté à cet acheteur**
 * (`documentation/promotions/plan-une-seule-bouteille.md`, U2) — déclaré par les
 * cadeaux, implémenté par la commande, qui sait chiffrer ; relié dans
 * `appBootstrap/wiring/lafoliecoffee/gift-values.module.ts`.
 *
 * Un port à part de `GiftArticlesReader` : ses articles se lisent comme l'équipe les
 * voit, à un prix qui n'est pas celui du client.
 */
export abstract class GiftValuesReader {
  /**
   * Le prix d'entrée de sa clientèle, avant toute promotion. `null` : il ne peut pas
   * acheter l'article, ou l'article ne coûte rien — jamais une erreur, le cadeau reste
   * dû sans valeur dite.
   */
  abstract valueOf(sku: string, buyer: GiftedBuyer): Promise<OrderGiftValue | null>;
}
