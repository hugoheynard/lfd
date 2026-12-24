/**
 * **Combien de billets valables**, par séance (`plan-des-salles.md`, « Attribuer après la
 * vente ») : offerts et déjà entrés compris, annulés non. Pas `TakenSeats`, qui compte
 * aussi les places gardées le temps d'un achat : un panier n'ouvre pas une salle.
 */
export abstract class SoldTickets {
  /** Une séance sans billet, ou hors des sociétés données, est absente. */
  abstract bySession(
    eventIds: readonly string[],
    legalEntityIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>>;
}
