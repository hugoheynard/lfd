import type { Selection } from "../selection.js";

/** **Les sélections, en écriture** (`plan-e4.md`, § 5.2), dans la transaction de l'appelant. */
export abstract class SelectionRepository {
  /**
   * Enregistre une sélection neuve.
   *
   * @returns `false` : une autre sélection `open` ou `paying` porte déjà cette
   *   adresse pour cet événement (`selection_one_unclosed_per_email`) ; rien
   *   n'est écrit.
   */
  abstract add(selection: Selection): Promise<boolean>;

  /**
   * Relit une sélection en la VERROUILLANT (`FOR UPDATE`) jusqu'à la fin de la
   * transaction : tout geste qui garde ou rend des places la prend d'abord,
   * après l'événement, avant la jauge (`plan-e5.md`, § 6.0).
   */
  abstract loadForUpdate(selectionId: string): Promise<Selection | null>;

  /**
   * Écrit l'état de la sélection et de ses gardes : les gardes neuves, et les
   * gardes que la sélection vient de rendre, chacune par une écriture
   * conditionnelle sur `state = 'held'` ; puis l'utilisation du code, dont le
   * compteur bouge avec elle (une utilisation neuve se prend comme une place).
   *
   * @throws {SeatHoldAlreadyReleasedError} une garde était déjà rendue en base.
   * @throws {PromoCodeUsedUpError} le code posé a servi autant de fois que prévu.
   */
  abstract save(selection: Selection): Promise<void>;
}
