import {
  SeparateInvoiceChoiceInHouseError,
  SeparateInvoiceChoicePaidByPrincipalError,
} from "../errors/separate-invoice-choice-errors.js";
import type { NamedRef } from "../events/journal-names.js";

/** L'état que l'adaptateur relit : la société, son réglage, et qui paie ses factures. */
export interface SeparateInvoiceChoiceState {
  readonly company: NamedRef;
  /** Le réglage rangé ; `false` sans ligne. */
  readonly enabled: boolean;
  /** Le principal qui paie ses factures aujourd'hui ; `null` : elle paie les siennes. */
  readonly payer: NamedRef | null;
  /** Un de nos restaurants : ses commandes sont internes, sans facture. */
  readonly inHouse: boolean;
}

/** L'agent qui règle, figé sur la ligne écrite. */
export interface SeparateInvoiceChoiceRecorder {
  readonly staffUserId: string;
  readonly name: string;
  readonly role: string;
}

/** Le geste à écrire : sa valeur, son instant, son auteur. */
export interface SeparateInvoiceChoiceChange {
  readonly enabled: boolean;
  readonly recordedAt: Date;
  readonly recordedBy: SeparateInvoiceChoiceRecorder;
}

/**
 * **« Ce client peut demander une facture à part »**
 * (`plan-facturer-une-commande-a-part.md`, § 4.5) : un seul booléen, fermé au
 * départ, lu sur le PAYEUR par la passation.
 *
 * L'agrégat porte la règle qui peut refuser : il ne s'ouvre pas sur un site
 * payé par son principal ni sur un de nos restaurants, où il serait sans
 * effet. Le fermer est toujours
 * permis : une ligne ouverte avant un rattachement doit pouvoir s'éteindre,
 * sans quoi elle se réveillerait au détachement.
 */
export class SeparateInvoiceChoice {
  private pending: SeparateInvoiceChoiceChange | null = null;

  private constructor(private readonly state: SeparateInvoiceChoiceState) {}

  static of(state: SeparateInvoiceChoiceState): SeparateInvoiceChoice {
    return new SeparateInvoiceChoice(state);
  }

  get company(): NamedRef {
    return this.state.company;
  }

  /** Ce que le geste écrit ; `null` : rien ne change. */
  get change(): SeparateInvoiceChoiceChange | null {
    return this.pending;
  }

  /**
   * Ouvre ou ferme le choix.
   *
   * @returns `false` : il est déjà dans l'état demandé, rien à écrire.
   * @throws {SeparateInvoiceChoicePaidByPrincipalError} l'ouvrir sur un site
   *   payé par son principal.
   * @throws {SeparateInvoiceChoiceInHouseError} l'ouvrir sur un de nos restaurants.
   */
  set(enabled: boolean, at: Date, recorder: SeparateInvoiceChoiceRecorder): boolean {
    const { company, inHouse, payer } = this.state;
    if (enabled && payer !== null) {
      throw new SeparateInvoiceChoicePaidByPrincipalError(company.name, payer.name);
    }
    if (enabled && inHouse) {
      throw new SeparateInvoiceChoiceInHouseError(company.name);
    }
    if (enabled === this.state.enabled) {
      return false;
    }
    this.pending = { enabled, recordedAt: at, recordedBy: recorder };
    return true;
  }
}
