/**
 * La référence de commande donnée par le client que ces commandes portent
 * **maintenant** (§ 5 du `reference-de-commande-du-client.md`) — relue
 * par l'émission sous le verrou des lignes `orders`, avec les annulations et
 * les engagements : une correction passée entre la préparation et le verrou
 * part avec la facture, jamais l'ancienne valeur. `null` : la commande n'en
 * porte pas. Une commande inconnue est absente de la carte.
 */
export abstract class OrderExternalNumbersReader {
  abstract externalNumbersOf(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, string | null>>;
}
