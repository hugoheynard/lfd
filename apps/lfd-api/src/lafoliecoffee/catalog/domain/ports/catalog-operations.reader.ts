import type { CatalogOperationAudience } from "../operation-audience.js";
import type { OperationImageFacts, OperationText } from "../entities/catalog-operation.js";

/**
 * **Une opération telle qu'un vendeur l'applique** : tenue, non masquée, à
 * une clientèle au moins, la surcharge de la réception déjà combinée (D9).
 */
export interface SellableOperation {
  readonly key: string;
  readonly name: OperationText;
  readonly lede: OperationText | null;
  /** `focal` : celui que le dernier push a lu à la médiathèque (§7 bis de la médiathèque). */
  readonly image: OperationImageFacts | null;
  readonly announceFrom: Date;
  /** `null` = on commande dès l'annonce. */
  readonly orderFrom: Date | null;
  /** La clôture des commandes ; `null`, avec `pickupUntil` : une opération sans fin. */
  readonly orderUntil: Date | null;
  /** Jours `AAAA-MM-JJ` ; leur traduction en instant passe par le fuseau de Paris. */
  readonly pickupFrom: string;
  readonly pickupUntil: string | null;
  /** La clientèle EFFECTIVE — jamais « personne », une telle opération n'est pas rendue. */
  readonly audience: CatalogOperationAudience;
  /** La sélection moins les articles retirés à la réception, dans l'ordre du rayon. */
  readonly skus: readonly string[];
  /**
   * La vitrine dit l'heure de clôture, pas seulement le jour. Lu une fois les
   * opérations au commerce ; absent avant (la vitrine n'en dit rien).
   */
  readonly showsOrderUntilTime?: boolean | undefined;
}

/** Une opération sans son image : ce qu'une règle juge, rien de ce qu'un écran montre. */
export type OperationSelection = Omit<SellableOperation, "image">;

/**
 * **Ce que ceux qui VENDENT lisent des opérations** (D5) — pour le lot 3 du
 * plan des opérations datées, qui en fera `operationAccess` (D4).
 *
 * ⚠️ Le 2026-09-24, AUCUN vendeur ne l'appelle encore : le lot 2 pose le
 * lecteur, le lot 3 branche la garde, et les deux partent dans le même merge.
 * Tant que ce n'est pas le cas, `operationOnly` ne restreint aucune vente.
 *
 * Deux questions, deux méthodes : les opérations qu'on applique, et les
 * articles qui ne se vendent QUE par elles (D3). Le lecteur ne tranche rien —
 * « vendable maintenant ? » appartient à la fonction pure du lot 3, avec
 * l'horloge du serveur.
 */
export abstract class CatalogOperationsReader {
  /** Les opérations appliquées, l'annonce la plus récente d'abord (D8). */
  abstract sellableOperations(): Promise<readonly SellableOperation[]>;

  /**
   * Les mêmes, sans leur image : son texte se lit à la médiathèque à chaque appel.
   * Pour une règle jugée à chaque devis, qui n'en montre rien.
   */
  abstract sellableSelections(): Promise<readonly OperationSelection[]>;

  /** Les SKU en vente marqués « vendus seulement pendant une opération ». */
  abstract operationOnlySkus(): Promise<ReadonlySet<string>>;
}
