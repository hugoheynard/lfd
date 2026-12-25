import type { OrderClientele, OrderLineAllergens } from "@lfd/contracts";

/** Les SKU de vente d'opérations, par clé d'opération. */
export type OperationSkus = ReadonlyMap<string, readonly string[]>;

/**
 * **Les articles des opérations qu'une offre peut nommer.** L'offre porte une
 * clé ; les articles restent au contexte des opérations.
 */
export abstract class GiftOperationsReader {
  /**
   * Les opérations **annoncées** à cette clientèle à cet instant. Une opération
   * masquée, pas encore annoncée ou réservée à l'autre clientèle est absente :
   * ni la passation ni la boutique ne doivent en laisser rien voir.
   */
  abstract announcedTo(clientele: OrderClientele, at: Date): Promise<OperationSkus>;

  /**
   * Les articles d'une opération, **masquée ou retirée comprise** — pour juger
   * une commande déjà passée (C8). `null` si la clé est inconnue.
   */
  abstract everIn(operationKey: string): Promise<readonly string[] | null>;

  /** Les articles d'une opération qui n'est pas retirée ; `null` sinon. */
  abstract runningIn(operationKey: string): Promise<readonly string[] | null>;
}

/** L'article qu'une offre donne, tel que le catalogue le décrit aujourd'hui. */
export interface GiftArticle {
  readonly sku: string;
  readonly name: string;
  /** Ses traductions ; vides quand rien n'est traduit. */
  readonly translations: { readonly en?: string; readonly it?: string };
  readonly saleUnit: "piece" | "weight";
  readonly vatRate: number;
  readonly image: {
    readonly url: string;
    readonly alt: string;
    readonly focal: { readonly x: number; readonly y: number } | null;
  } | null;
  readonly allergens: OrderLineAllergens | null;
  readonly productId: string | null;
  readonly categoryId: string | null;
  readonly madeToOrder: boolean | null;
}

/** **Le catalogue, vu par une offre.** Aucun prix n'en sort : un cadeau n'en a pas. */
export abstract class GiftArticlesReader {
  /**
   * Les articles, lus comme l'équipe les voit : masqués à une clientèle ou
   * « Équipe seulement » compris. Un SKU introuvable est absent.
   */
  abstract describe(skus: readonly string[]): Promise<ReadonlyMap<string, GiftArticle>>;

  /** Le produit dont chaque article est une déclinaison ; un article retiré est absent. */
  abstract productsOf(skus: readonly string[]): Promise<ReadonlyMap<string, string>>;

  /** L'article se vend-il en ligne à cette clientèle, à tout le monde ? */
  abstract isSoldOnlineTo(sku: string, clientele: OrderClientele): Promise<boolean>;

  /** Parmi ces articles, ceux servis à cet acheteur ; `companyId` à `null` : le public. */
  abstract servedAmong(
    skus: readonly string[],
    companyId: string | null,
  ): Promise<ReadonlySet<string>>;
}
