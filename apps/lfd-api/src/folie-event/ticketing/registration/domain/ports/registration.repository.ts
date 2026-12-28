import type { Registration } from "../registration.js";

/** **Les inscriptions, en écriture** — et la relecture d'une demande rejouée. */
export abstract class RegistrationRepository {
  /** L'inscription née de cette demande ; `null` : la demande n'a rien enregistré. */
  abstract byRequestId(requestId: string): Promise<Registration | null>;

  /**
   * Enregistre une inscription neuve, dans la transaction de l'appelant.
   *
   * @returns `false` : une inscription porte déjà ce `requestId` (la même
   *   demande, partie deux fois en même temps) ; rien n'est écrit, et
   *   l'appelant annule sa transaction pour relire celle qui a gagné.
   */
  abstract add(registration: Registration): Promise<boolean>;

  abstract load(registrationId: string): Promise<Registration | null>;

  /**
   * Écrit le rappel que `remind` vient de poser.
   *
   * 🔴 Une écriture CONDITIONNELLE (`WHERE reminded_at IS NULL`), et c'est
   * voulu : deux balayages qui se croisent ne demandent qu'un rappel. Un
   * `load → save` y perdrait cette garantie pour zéro invariant de plus.
   *
   * @returns `true` si cet appel a posé le rappel ; `false` : un autre l'avait fait.
   */
  abstract saveReminder(registration: Registration): Promise<boolean>;
}

/** **Les inscriptions à rappeler** : la lecture du balayage horaire. */
export abstract class DueRemindersReader {
  /**
   * Les inscriptions pas encore rappelées dont la séance commence dans les
   * prochaines `withinMs` millisecondes après `at`, faites plus de `withinMs`
   * avant ce début, et qui tiennent au moins un billet valide.
   */
  abstract due(at: Date, withinMs: number): Promise<readonly string[]>;
}
