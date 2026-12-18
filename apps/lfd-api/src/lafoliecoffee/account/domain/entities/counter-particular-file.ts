import {
  CounterParticularConnectableError,
  CounterParticularEmailTakenError,
  CounterParticularHasEmailError,
  CounterParticularIsMemberError,
} from "../errors/particular-errors.js";
import type { EmailAddress } from "../value-objects/email-address.js";

/** La fiche telle que la persistance la rend. */
export interface CounterParticularFileState {
  readonly id: string;
  /** `null` : la fiche n'a pas d'adresse (`''` en base). */
  readonly email: EmailAddress | null;
  /** Vrai si la personne se connecte (`auth0_sub` posé). */
  readonly connectable: boolean;
  /** Vrai si la personne est rattachée à une société. */
  readonly member: boolean;
}

/** L'autre fiche qui porte déjà l'adresse, si elle existe. */
export interface EmailHolder {
  readonly id: string;
  readonly firstName: string;
}

/**
 * **La fiche d'un particulier, vue par le comptoir** : ce que l'équipe peut y
 * changer sans que la personne se connecte.
 *
 * Son invariant : une adresse ne s'ajoute qu'à une fiche de particulier, sans
 * connexion, qui n'en a pas — et seulement si aucune autre fiche ne la porte
 * (une adresse, une fiche : c'est par elle que la première connexion reprend
 * la fiche invitée).
 */
export class CounterParticularFile {
  private constructor(
    readonly id: string,
    private currentEmail: EmailAddress | null,
    private readonly connectable: boolean,
    private readonly member: boolean,
  ) {}

  static rehydrate(state: CounterParticularFileState): CounterParticularFile {
    return new CounterParticularFile(state.id, state.email, state.connectable, state.member);
  }

  get email(): EmailAddress | null {
    return this.currentEmail;
  }

  /**
   * @param holder l'autre fiche qui porte déjà `email`, lue sous le verrou de l'adresse.
   * @throws {CounterParticularIsMemberError} la personne est rattachée à une société.
   * @throws {CounterParticularConnectableError} la personne se connecte.
   * @throws {CounterParticularHasEmailError} la fiche a déjà une adresse.
   * @throws {CounterParticularEmailTakenError} une autre fiche porte l'adresse.
   */
  addEmail(email: EmailAddress, holder: EmailHolder | null): void {
    if (this.member) {
      throw new CounterParticularIsMemberError(this.id);
    }
    if (this.connectable) {
      throw new CounterParticularConnectableError(this.id);
    }
    if (this.currentEmail !== null) {
      throw new CounterParticularHasEmailError(this.id);
    }
    if (holder !== null && holder.id !== this.id) {
      throw new CounterParticularEmailTakenError(holder.id, holder.firstName);
    }
    this.currentEmail = email;
  }
}
