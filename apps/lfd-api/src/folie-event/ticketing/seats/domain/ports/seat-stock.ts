import type { SeatClaim, SeatReturn } from "../seat-claim.js";

/**
 * **La jauge** : le compte des places prises, par séance et par tarif
 * (`plan-e2.md`, § 5.1). Les deux méthodes s'appellent **dans la transaction
 * de l'appelant**, après qu'il a lu la séance au programme (`OpenSessions`,
 * qui verrouille l'événement en partage) : un refus lève une erreur, et
 * l'appelant annule tout ce qui a été pris avant.
 */
export abstract class SeatStock {
  /**
   * Prend les places par une écriture conditionnelle : la séance d'abord, puis
   * chaque tarif dans l'ordre de son identifiant. Jamais au-delà de la capacité
   * ni d'un quota, même sous des prises simultanées.
   *
   * @throws {SessionFullError} la séance n'a plus assez de places.
   * @throws {TicketTypeSoldOutError} un tarif a atteint son quota.
   */
  abstract take(claim: SeatClaim): Promise<void>;

  /**
   * Rend des places, dans le même ordre. À n'appeler que pour un billet dont
   * l'annulation vient d'être écrite : c'est elle qui garantit qu'une place ne
   * revient qu'une fois.
   *
   * @throws {SeatsOverReturnedError} plus de places rendues que prises.
   */
  abstract giveBack(returned: SeatReturn): Promise<void>;
}
