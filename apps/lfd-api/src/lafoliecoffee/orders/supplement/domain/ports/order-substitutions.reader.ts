import type { SaleUnit } from "@lfd/money";

/** Un article, tel qu'un bon l'imprime : son nom et sa quantité, des grammes au poids. */
export interface SubstitutedArticle {
  readonly sku: string;
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
}

/**
 * **Un remplacement d'article, tel que les bons le disent**
 * (`le-pointage-et-les-rattrapages.md`, partie 7) : le bon d'origine
 * imprime « Baguette tradition ×2 — remplacée par Pain de campagne ×2 (BL …) »,
 * et celui du complément « En remplacement de Baguette tradition ×2 (CMD-…) ».
 */
export interface OrderSubstitution {
  readonly originOrderId: string;
  readonly originOrderNumber: string;
  readonly supplementOrderId: string;
  readonly supplementOrderNumber: string;
  /** Le bon du complément, `null` tant qu'il n'existe pas (dans l'unité qui l'écrit). */
  readonly supplementNoteNumber: string | null;
  /**
   * Les paires, dans l'ordre de la saisie : l'article remplacé sur le bon
   * d'origine, et SON remplaçant sur le complément. Une au moins.
   */
  readonly pairs: readonly SubstitutedPair[];
  /**
   * La remise de plafond du complément (`order_discounts`, `kind = ceiling`),
   * HT en centimes : ce qui l'a ramené au prix commandé. `null` sans remise —
   * un remplaçant moins cher, ou « au prix du remplacement ».
   */
  readonly ceilingCents: number | null;
}

/** Une paire d'un remplacement : « 3 × Croissant — remplacé par 2 × Brioche ». */
export interface SubstitutedPair {
  readonly replaced: SubstitutedArticle;
  readonly replacement: SubstitutedArticle;
}

/**
 * Port de **lecture** des remplacements (`order_supplement`, `kind =
 * substitution`) que les commandes publient pour le papier des bons : ceux
 * dont la commande est l'origine ou le complément. Une seule lecture par lot.
 */
export abstract class OrderSubstitutionsReader {
  abstract substitutionsOf(orderIds: readonly string[]): Promise<readonly OrderSubstitution[]>;
}

/** Aucun remplacement : le papier ne dit rien de plus. */
export class NoOrderSubstitutions extends OrderSubstitutionsReader {
  substitutionsOf(): Promise<readonly OrderSubstitution[]> {
    return Promise.resolve([]);
  }
}
