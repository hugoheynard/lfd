/**
 * **Ce que les pièces reçues de ces articles de commande ont coûté**
 * (`plan-stock.md`, § 9.1, § 10.3 bis) : le prix fournisseur au taux figé à la
 * réception, plus leur part des frais d'approche. Un coût connu après la
 * réception n'y est pas. Par lot, en une requête.
 */
export abstract class ReceivedValuesReader {
  /** En millicentimes d'euro ; un article jamais reçu n'a pas d'entrée. */
  abstract receivedValuesOf(orderItemIds: readonly string[]): Promise<ReadonlyMap<string, bigint>>;
}
