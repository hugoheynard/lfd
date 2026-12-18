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
}
