import type { AdjustmentDraftGesture } from "@lfd/contracts";

import {
  DraftChangedConcurrentlyError,
  DraftNotOpenError,
  DraftOfAnotherGestureError,
} from "../errors/draft-errors.js";
import { sameDocument } from "../services/gesture-documents.js";
import type { GestureDocument } from "./adjustment-proposal.js";

/** Les sorts d'un brouillon (CHECK) ; il n'est jamais effacé. */
export type AdjustmentDraftStatus = "open" | "proposed" | "abandoned";

/**
 * Le geste d'un brouillon (CHECK) : un geste qui porte des articles — le
 * remplacement, le livré corrigé, le complément —, aux valeurs des
 * propositions.
 */
export type { AdjustmentDraftGesture };

/** L'état entier d'un brouillon, tel que l'adaptateur le range. */
export interface AdjustmentDraftState {
  readonly id: string;
  readonly orderId: string;
  readonly gesture: AdjustmentDraftGesture;
  /** La saisie, opaque : seul le schéma du geste la lit. */
  readonly payload: GestureDocument;
  /** La version du bon remis de rang 1 au début de la saisie. */
  readonly noteContentVersion: number;
  readonly revision: number;
  readonly updatedByStaffId: string;
  readonly updatedAt: Date;
  readonly status: AdjustmentDraftStatus;
  /** La proposition née de lui, en `proposed` seulement. */
  readonly proposalId: string | null;
}

/** L'état lu en base : l'adaptateur conditionne l'écriture sur les deux. */
export interface AdjustmentDraftOrigin {
  readonly status: AdjustmentDraftStatus;
  readonly revision: number;
}

/** Ce qu'ouvrir un brouillon demande. */
export interface AdjustmentDraftOpening {
  readonly id: string;
  readonly orderId: string;
  readonly gesture: AdjustmentDraftGesture;
  readonly payload: GestureDocument;
  readonly noteContentVersion: number;
  readonly staffId: string;
  readonly at: Date;
}

/** La première révision d'un brouillon. */
const FIRST_REVISION = 1;

/** Les anciens gestes du livré dont « Revoir le bon remis » reprend le brouillon. */
export const TAKEN_OVER_GESTURES: readonly AdjustmentDraftGesture[] = [
  "delivered_correction",
  "supplement",
  "substitution",
];

/**
 * **Le brouillon d'un rattrapage** (`le-pointage-et-les-rattrapages.md`) :
 * la saisie en cours d'un geste, partagée par l'équipe, en concurrence
 * optimiste. Un ouvert au plus par commande et par geste.
 *
 * ```
 * open ──propose──▶ proposed ──reopen──▶ open
 *   │                  │
 *   └──abandon──▶ abandoned ◀──abandon──┘
 * ```
 *
 * Réviser une saisie égale à la courante ne change rien et rend la révision
 * courante, quelle que soit celle lue : le rejeu d'un enregistrement déjà
 * fait n'est pas un conflit. Une saisie DIFFÉRENTE sur une révision qui n'est
 * plus la dernière est refusée — jamais écrasée. Proposer exige la dernière
 * révision : on propose ce qu'on a vu.
 */
export class AdjustmentDraft {
  private current: AdjustmentDraftState;

  private constructor(
    state: AdjustmentDraftState,
    /** L'état lu en base ; `null` pour un brouillon neuf. */
    readonly origin: AdjustmentDraftOrigin | null,
  ) {
    this.current = state;
  }

  static open(opening: AdjustmentDraftOpening): AdjustmentDraft {
    return new AdjustmentDraft(
      {
        id: opening.id,
        orderId: opening.orderId,
        gesture: opening.gesture,
        payload: opening.payload,
        noteContentVersion: opening.noteContentVersion,
        revision: FIRST_REVISION,
        updatedByStaffId: opening.staffId,
        updatedAt: opening.at,
        status: "open",
        proposalId: null,
      },
      null,
    );
  }

  static rehydrate(state: AdjustmentDraftState): AdjustmentDraft {
    return new AdjustmentDraft(state, { status: state.status, revision: state.revision });
  }

  get id(): string {
    return this.current.id;
  }

  get orderId(): string {
    return this.current.orderId;
  }

  get revision(): number {
    return this.current.revision;
  }

  get status(): AdjustmentDraftStatus {
    return this.current.status;
  }

  /** Vrai : une transition attend d'être rangée. */
  get changed(): boolean {
    return (
      this.origin === null ||
      this.origin.status !== this.current.status ||
      this.origin.revision !== this.current.revision
    );
  }

  /**
   * Remplace la saisie. Rend la révision à renvoyer au prochain enregistrement.
   *
   * @throws {DraftNotOpenError} le brouillon n'est plus ouvert.
   * @throws {DraftChangedConcurrentlyError} une saisie différente sur une révision dépassée.
   */
  revise(payload: GestureDocument, readRevision: number, staffId: string, at: Date): number {
    this.assertOpen();
    if (sameDocument(payload, this.current.payload)) {
      return this.current.revision;
    }
    if (readRevision !== this.current.revision) {
      throw new DraftChangedConcurrentlyError();
    }
    this.current = {
      ...this.current,
      payload,
      revision: this.current.revision + 1,
      updatedByStaffId: staffId,
      updatedAt: at,
    };
    return this.current.revision;
  }

  /**
   * La proposition est née de ce brouillon, sur la révision lue. Elle est du
   * geste du brouillon : la saisie d'un geste ne devient jamais la
   * proposition d'un autre.
   *
   * @throws {DraftOfAnotherGestureError} la proposition est d'un autre geste.
   * @throws {DraftNotOpenError} le brouillon n'est plus ouvert.
   * @throws {DraftChangedConcurrentlyError} la révision lue n'est plus la dernière.
   */
  propose(
    proposalId: string,
    gesture: AdjustmentDraftGesture,
    readRevision: number,
    staffId: string,
    at: Date,
  ): void {
    if (gesture !== this.current.gesture) {
      throw new DraftOfAnotherGestureError();
    }
    this.assertOpen();
    if (readRevision !== this.current.revision) {
      throw new DraftChangedConcurrentlyError();
    }
    this.current = {
      ...this.current,
      status: "proposed",
      proposalId,
      updatedByStaffId: staffId,
      updatedAt: at,
    };
  }

  /**
   * Sa proposition a été refusée ou retirée : la saisie redevient ouverte,
   * telle qu'elle était. Qui l'a touchée en dernier ne change pas — le refus
   * n'a pas touché la saisie.
   *
   * @throws {DraftNotOpenError} le brouillon n'est pas proposé.
   */
  reopen(): void {
    if (this.current.status !== "proposed") {
      throw new DraftNotOpenError();
    }
    this.current = { ...this.current, status: "open", proposalId: null };
  }

  /**
   * Abandonné : à la demande, ou parce qu'un autre brouillon a été ouvert
   * pendant que sa proposition attendait. Un brouillon déjà abandonné reste
   * tel quel.
   */
  abandon(staffId: string, at: Date): void {
    if (this.current.status === "abandoned") {
      return;
    }
    this.current = {
      ...this.current,
      status: "abandoned",
      proposalId: null,
      updatedByStaffId: staffId,
      updatedAt: at,
    };
  }

  /**
   * **Repris par « Revoir le bon remis »** : la saisie d'un des trois anciens
   * gestes du livré est passée dans la revue, qui vient d'être proposée. Le
   * brouillon se clôt, sur la révision lue — une saisie faite depuis par un
   * collègue n'est pas close sans avoir été vue.
   *
   * @throws {DraftOfAnotherGestureError} le brouillon n'est pas d'un geste que la revue reprend.
   * @throws {DraftNotOpenError} le brouillon n'est plus ouvert.
   * @throws {DraftChangedConcurrentlyError} la révision lue n'est plus la dernière.
   */
  takeOver(readRevision: number, staffId: string, at: Date): void {
    if (!TAKEN_OVER_GESTURES.includes(this.current.gesture)) {
      throw new DraftOfAnotherGestureError();
    }
    this.assertOpen();
    if (readRevision !== this.current.revision) {
      throw new DraftChangedConcurrentlyError();
    }
    this.current = {
      ...this.current,
      status: "abandoned",
      proposalId: null,
      updatedByStaffId: staffId,
      updatedAt: at,
    };
  }

  /** La version du bon d'aujourd'hui n'est plus celle du début de la saisie. */
  noteChangedSince(currentVersion: number | null): boolean {
    return currentVersion !== this.current.noteContentVersion;
  }

  toSnapshot(): AdjustmentDraftState {
    return this.current;
  }

  private assertOpen(): void {
    if (this.current.status !== "open") {
      throw new DraftNotOpenError();
    }
  }
}
