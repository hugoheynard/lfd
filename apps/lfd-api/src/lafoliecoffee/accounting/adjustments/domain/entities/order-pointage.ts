import { POINTAGE_NOTE_MAX } from "@lfd/contracts";

import {
  PointageAlreadyRetractedError,
  PointageNoteTooLongError,
} from "../errors/pointage-errors.js";

/**
 * Pourquoi un pointage ne vaut plus — une VALEUR écrite (CHECK
 * `order_pointage_retraction_cause_known`) : `staff`, dépointé à la main ;
 * `adjusted`, un rattrapage enregistré après lui ; `settlement_corrected`, le
 * solde de la commande corrigé après lui.
 */
export type PointageRetractionCause = "staff" | "adjusted" | "settlement_corrected";

/** Ce qui fait tomber un pointage tout seul, sans auteur. */
export type PointageFallCause = Exclude<PointageRetractionCause, "staff">;

export interface PointageRetraction {
  readonly at: Date;
  /** La fiche staff qui a dépointé ; `null` quand le pointage est tombé tout seul. */
  readonly byStaffId: string | null;
  readonly cause: PointageRetractionCause;
}

/** L'état d'un pointage, tel que la base le garde. */
export interface OrderPointageState {
  readonly id: string;
  readonly orderId: string;
  /** Le numéro de la commande au pointage (`ORD-…`). */
  readonly orderReference: string;
  readonly pointedAt: Date;
  readonly pointedByStaffId: string;
  /** La note, rognée ; vide s'il n'y en a pas. */
  readonly note: string;
  readonly intentKey: string;
  readonly retraction: PointageRetraction | null;
}

/** Ce que pointer une commande demande. */
export interface PointInput {
  readonly id: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly pointedAt: Date;
  readonly pointedByStaffId: string;
  readonly note: string;
  readonly intentKey: string;
}

/**
 * **Le pointage d'une commande** — « vue par untel, tel jour, avec cette
 * note » (`plan-pointage-avant-facture.md`, § 6, § 27 et § 28), la seule chose
 * que la page possède.
 *
 * En ajout : un pointage se retire UNE fois — à la main, ou tout seul quand
 * un rattrapage ou un solde corrigé change ce qui a été vu — et ne se
 * modifie jamais. Repointer, c'est un nouveau pointage. La base tient la même
 * règle (déclencheur `order_pointage_append_only`) et l'unicité du pointage
 * vivant (index partiel).
 */
export class OrderPointage {
  private constructor(private state: OrderPointageState) {}

  /** @throws {PointageNoteTooLongError} la note dépasse {@link POINTAGE_NOTE_MAX}. */
  static point(input: PointInput): OrderPointage {
    const note = input.note.trim();
    if (note.length > POINTAGE_NOTE_MAX) {
      throw new PointageNoteTooLongError(POINTAGE_NOTE_MAX);
    }
    return new OrderPointage({ ...input, note, retraction: null });
  }

  /** Relit un pointage rangé ; ses règles ont été jugées à son écriture. */
  static rehydrate(state: OrderPointageState): OrderPointage {
    return new OrderPointage(state);
  }

  get id(): string {
    return this.state.id;
  }

  get orderId(): string {
    return this.state.orderId;
  }

  get orderReference(): string {
    return this.state.orderReference;
  }

  get isLive(): boolean {
    return this.state.retraction === null;
  }

  /**
   * Dépointé à la main.
   *
   * @throws {PointageAlreadyRetractedError} il ne valait déjà plus.
   */
  retractBy(staffId: string, at: Date): void {
    this.retract({ at, byStaffId: staffId, cause: "staff" });
  }

  /**
   * Tombé tout seul : ce qui avait été vu a changé depuis.
   *
   * @throws {PointageAlreadyRetractedError} il ne valait déjà plus.
   */
  fall(cause: PointageFallCause, at: Date): void {
    this.retract({ at, byStaffId: null, cause });
  }

  toSnapshot(): OrderPointageState {
    return this.state;
  }

  /** Le retrait que ce pointage porte, `null` tant qu'il vaut. */
  get retraction(): PointageRetraction | null {
    return this.state.retraction;
  }

  private retract(retraction: PointageRetraction): void {
    if (this.state.retraction !== null) {
      throw new PointageAlreadyRetractedError(this.state.orderReference);
    }
    // Une horloge en retard sur le pointage ne fait pas un retrait antérieur
    // à ce qu'il retire (CHECK `order_pointage_retracted_after_pointed`).
    const at =
      retraction.at.getTime() < this.state.pointedAt.getTime()
        ? this.state.pointedAt
        : retraction.at;
    this.state = { ...this.state, retraction: { ...retraction, at } };
  }
}
