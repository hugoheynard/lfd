import type { SaleUnit } from "@lfd/money";

/** Un article que porte un complément « geste commercial » ; des grammes au poids. */
export interface GesturedArticle {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
}

/**
 * **Un complément « geste commercial »** : des articles de la commande
 * d'origine, sortis de son bon et refacturés à prix réduit sur une commande à
 * part. Ils sont bien partis : l'origine ne les dit pas « non livrés », et ne
 * peut pas les reprendre.
 */
export interface GestureSupplement {
  readonly originOrderId: string;
  readonly supplementOrderId: string;
  readonly supplementOrderNumber: string;
  readonly recordedAt: Date;
  readonly articles: readonly GesturedArticle[];
}

/**
 * Port de **lecture** des compléments « geste commercial » de ces commandes
 * d'origine, par ordre d'écriture ; un complément annulé — ramené sur le bon
 * de l'origine compris — n'y est pas. Une
 * seule lecture par lot. À part d'`OrderSupplementLinksReader`, qui ne porte
 * aucun article (ISP).
 */
export abstract class GestureSupplementsReader {
  abstract onOrigins(originOrderIds: readonly string[]): Promise<readonly GestureSupplement[]>;
}

/** Aucun geste : rien à dire de plus. */
export class NoGestureSupplements extends GestureSupplementsReader {
  onOrigins(): Promise<readonly GestureSupplement[]> {
    return Promise.resolve([]);
  }
}
