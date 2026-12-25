import type { Instant } from "../../../../platform/context/request-context.js";

/** Une opération que les particuliers voient à cet instant, et ce qu'elle vend. */
export interface PublicOperation {
  readonly name: string;
  /** Les SKU de vente, ceux que porte une commande. */
  readonly skus: ReadonlySet<string>;
}

/**
 * Ce que la passation demande de l'opération montrée seule aux particuliers.
 * Lu seulement quand une opération est choisie.
 */
export abstract class PublicOperationReader {
  /**
   * L'opération, si les particuliers la voient à `at`. `null` = masquée,
   * archivée, réservée aux pros, pas encore annoncée ou terminée : il n'y a
   * alors RIEN à leur vendre, jamais tout le catalogue.
   */
  abstract shownAt(key: string, at: Instant): Promise<PublicOperation | null>;

  /** Le nom des articles, pour les nommer dans un refus ; un article inconnu est absent. */
  abstract namesOf(skus: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/** Aucune opération connue : une clé posée refuse donc tout. Pour les doubles des suites. */
export const NO_PUBLIC_OPERATION: PublicOperationReader = {
  shownAt: () => Promise.resolve(null),
  namesOf: () => Promise.resolve(new Map()),
};
