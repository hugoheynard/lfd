/**
 * **Les places d'une adresse à une séance** — billets valides ou entrés, et
 * places gardées dans ses sélections (`plan-e4.md`, § 5.2) —, comptées sous un
 * verrou (`plan-e2.md`, § 5.2). Le verrou est consultatif, sur
 * `(séance, adresse)`, pris dans la transaction de l'appelant et relâché à sa
 * fin : deux demandes simultanées de la même adresse passent l'une après
 * l'autre, et la seconde compte les billets que la première vient d'émettre.
 *
 * Une seule méthode, pour que l'ordre « verrouiller, puis compter » ne puisse
 * pas s'inverser.
 */
export abstract class AddressTickets {
  /** Par tarif ; un tarif absent n'a aucun billet. Le mur : la société dans la requête. */
  abstract heldUnderLock(
    legalEntityId: string,
    sessionId: string,
    email: string,
  ): Promise<ReadonlyMap<string, number>>;
}
