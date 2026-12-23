import type { SeatingRef } from "../../../channels/subjects/index.js";
import { PartyRequestAlreadyDecidedError } from "../errors/joining-errors.js";

export type PartyRequestOutcome = "pending" | "accepted" | "declined";

export interface AskedParty {
  readonly id: string;
  readonly subject: SeatingRef;
  /** Qui demande. */
  readonly bookingRef: string;
  /** Avec qui : la réservation dont le code a été entré. */
  readonly targetBookingRef: string;
  readonly requestedAt: Date;
}

export interface PartyRequestSnapshot extends AskedParty {
  readonly outcome: PartyRequestOutcome;
  readonly decidedAt: Date | null;
}

/**
 * **Une demande de réunion qui attend l'équipe** (`plan-de-table.md`, § 10) : une
 * des deux tablées est placée ou verrouillée, et un code n'y déplace personne.
 * Tranchée une fois, elle garde son issue.
 */
export class PartyRequest {
  private constructor(private state: PartyRequestSnapshot) {}

  static ask(asked: AskedParty): PartyRequest {
    return new PartyRequest({ ...asked, outcome: "pending", decidedAt: null });
  }

  static rehydrate(snapshot: PartyRequestSnapshot): PartyRequest {
    return new PartyRequest(snapshot);
  }

  get isPending(): boolean {
    return this.state.outcome === "pending";
  }

  /**
   * Le client entre un autre code avant la réponse : une seule demande attend, la
   * dernière. `false` : c'était déjà celle-là.
   *
   * @throws {PartyRequestAlreadyDecidedError}
   */
  retarget(targetBookingRef: string, at: Date): boolean {
    this.assertPending();
    if (this.state.targetBookingRef === targetBookingRef) {
      return false;
    }
    this.state = { ...this.state, targetBookingRef, requestedAt: at };
    return true;
  }

  /**
   * `false` : elle avait déjà cette issue.
   *
   * @throws {PartyRequestAlreadyDecidedError} l'autre issue est déjà écrite.
   */
  decide(accepted: boolean, at: Date): boolean {
    const outcome = accepted ? "accepted" : "declined";
    if (this.state.outcome === outcome) {
      return false;
    }
    this.assertPending();
    this.state = { ...this.state, outcome, decidedAt: at };
    return true;
  }

  toPersistence(): PartyRequestSnapshot {
    return this.state;
  }

  private assertPending(): void {
    if (!this.isPending) {
      throw new PartyRequestAlreadyDecidedError(this.state.outcome === "accepted");
    }
  }
}
