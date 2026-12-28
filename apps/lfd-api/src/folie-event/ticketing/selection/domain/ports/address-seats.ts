/**
 * **Ce qu'une adresse tient à une séance hors d'une sélection** (`plan-e4.md`,
 * § 5.2) : ses billets valides ou entrés, et les gardes `held` ou `paying` de
 * ses autres sélections, par tarif. Sous le même verrou consultatif que
 * l'inscription (`plan-e2.md`, § 5.2), pris dans la transaction de l'appelant
 * avant la jauge.
 */
export abstract class AddressSeats {
  abstract heldElsewhereUnderLock(input: {
    readonly legalEntityId: string;
    readonly sessionId: string;
    readonly email: string;
    readonly selectionId: string;
  }): Promise<ReadonlyMap<string, number>>;
}
