/** Un entrepôt en service, tel qu'on le choisit comme destination. */
export interface ActiveWarehouse {
  readonly id: string;
  readonly name: string;
}

/**
 * **Ces emplacements sont-ils des entrepôts en service ?** (`plan-stock.md`,
 * § 4.3) Les achats y confrontent l'entrepôt de destination d'une commande
 * fournisseur, sans lire les tables du stock. Par lot, en une requête.
 */
export abstract class ActiveWarehousesReader {
  /** Le nom de chaque entrepôt en service parmi `ids` ; un autre identifiant n'a pas d'entrée. */
  abstract namesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>>;

  /** Tous les entrepôts en service, par nom : de quoi choisir une destination. */
  abstract all(): Promise<readonly ActiveWarehouse[]>;
}
