import {
  ADJUSTMENT_PROPOSAL_NOTE_MAX,
  type AdjustmentProposalGesture,
  type AdjustmentProposalStatus,
} from "@lfd/contracts";

import {
  ProposalClosedError,
  ProposalExecutingError,
  ProposalNoteInvalidError,
  ProposalRejectedByAuthorError,
  ProposalSelfApprovalRefusedError,
  ProposalWithdrawalRefusedError,
  type ClosedProposalStatus,
} from "../errors/proposal-errors.js";
import type {
  SelfApprovalGround,
  SelfApprovalReason,
} from "../value-objects/self-approval-ground.js";
import type { AdjustmentApproval, TracedReason } from "./accounting-adjustment.js";

/** Une valeur JSON d'un document de geste. */
export type GestureValue =
  string | number | boolean | null | readonly GestureValue[] | GestureDocument;

/**
 * Un document de geste — `payload` ou `seen` —, opaque pour la proposition :
 * seul l'exécuteur du geste en connaît la forme, et le relit par son schéma.
 */
export interface GestureDocument {
  readonly [key: string]: GestureValue;
}

/**
 * Ce que le geste a rendu à la validation — plat, pour se ranger avec la
 * proposition et se rendre au rejeu : rien pour une annulation constatée, la
 * commande créée pour un complément.
 */
export type GestureResult = Readonly<Record<string, string | boolean | null>>;

/**
 * Ce que propose un rattrapage d'argent : le geste (la valeur du CHECK),
 * ce qu'il demande, et ce que l'auteur a vu. La proposition ne lit ni l'un
 * ni l'autre : un geste neuf s'ajoute par son exécuteur, sans la toucher.
 */
export interface ProposalAct {
  readonly gesture: AdjustmentProposalGesture;
  readonly payload: GestureDocument;
  readonly seen: GestureDocument;
}

/** Une validation en cours : qui valide, depuis quand. */
export interface ProposalExecution {
  readonly byStaffId: string;
  readonly since: Date;
}

/** Le sort d'une proposition close : qui, quand, et ce qu'il a dit. */
export interface ProposalDecision {
  readonly byStaffId: string;
  readonly at: Date;
  /** La note d'un refus ; `null` pour les autres sorts. */
  readonly note: string | null;
  /** Le refus du propriétaire d'une proposition échouée ; `null` pour les autres. */
  readonly failureMessage: string | null;
}

/** L'état entier d'une proposition, tel que l'adaptateur le range. */
export interface AdjustmentProposalState {
  readonly id: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly act: ProposalAct;
  /** Le code du motif, dans la liste du geste (CHECK). */
  readonly reasonCode: string;
  /** Le texte libre saisi, vide s'il n'y en a pas. */
  readonly reasonText: string;
  readonly proposedByStaffId: string;
  readonly proposedAt: Date;
  readonly intentKey: string;
  readonly status: AdjustmentProposalStatus;
  readonly execution: ProposalExecution | null;
  readonly decision: ProposalDecision | null;
  readonly adjustmentId: string | null;
  /** Ce que le geste a rendu, pour une proposition validée ; `null` sinon. */
  readonly result: GestureResult | null;
}

/** Ce que proposer demande. */
export interface ProposalDraft extends Pick<
  AdjustmentProposalState,
  "id" | "orderId" | "orderReference" | "act" | "proposedByStaffId" | "proposedAt" | "intentKey"
> {
  /** Le motif, déjà jugé par l'exécuteur du geste. */
  readonly reason: TracedReason;
}

/**
 * **Une proposition de rattrapage d'argent** — la validation à deux
 * (`le-pointage-et-les-rattrapages.md`) : une personne
 * propose, une autre valide, et le geste n'a lieu qu'à la validation.
 *
 * ```
 * pending ──startExecution──▶ executing ──approve──▶ approved
 *   │  ▲                         │  │
 *   │  └──────backToPending──────┘  └──fail──▶ failed
 *   ├──reject──▶ rejected
 *   └──withdraw──▶ withdrawn
 * ```
 *
 * L'auteur ne valide sa propre proposition que sur un motif
 * ({@link SelfApprovalGround}) : son droit propre, ou la validation à quatre
 * yeux éteinte ;
 * seul l'auteur retire ; un refus porte sa note ; refuser et retirer ne
 * partent que de l'attente. Une proposition `executing` se reprend par une
 * autre validation (une coupure entre le geste et la trace). L'adaptateur
 * conditionne chaque écriture sur l'état lu (`origin`) : un validateur
 * concurrent ne réécrit jamais un sort.
 */
export class AdjustmentProposal {
  private current: AdjustmentProposalState;

  private constructor(
    state: AdjustmentProposalState,
    /** L'état lu en base ; `null` pour une proposition neuve. */
    readonly origin: AdjustmentProposalStatus | null,
  ) {
    this.current = state;
  }

  static propose(draft: ProposalDraft): AdjustmentProposal {
    const { reason, ...rest } = draft;
    return new AdjustmentProposal(
      {
        ...rest,
        reasonCode: reason.code,
        reasonText: reason.text,
        status: "pending",
        execution: null,
        decision: null,
        adjustmentId: null,
        result: null,
      },
      null,
    );
  }

  static rehydrate(state: AdjustmentProposalState): AdjustmentProposal {
    return new AdjustmentProposal(state, state.status);
  }

  get id(): string {
    return this.current.id;
  }

  get orderId(): string {
    return this.current.orderId;
  }

  get orderReference(): string {
    return this.current.orderReference;
  }

  get act(): ProposalAct {
    return this.current.act;
  }

  get status(): AdjustmentProposalStatus {
    return this.current.status;
  }

  get proposedByStaffId(): string {
    return this.current.proposedByStaffId;
  }

  get intentKey(): string {
    return this.current.intentKey;
  }

  get adjustmentId(): string | null {
    return this.current.adjustmentId;
  }

  get result(): GestureResult | null {
    return this.current.result;
  }

  get reasonCode(): string {
    return this.current.reasonCode;
  }

  get reasonText(): string {
    return this.current.reasonText;
  }

  toSnapshot(): AdjustmentProposalState {
    return this.current;
  }

  /**
   * Une validation commence — ou reprend une validation restée en cours, par
   * qui que ce soit qui a le droit de valider.
   *
   * @throws {ProposalClosedError} déjà validée, refusée, retirée ou échouée.
   * @throws {ProposalSelfApprovalRefusedError} l'auteur, sans motif de se valider (`refused`).
   */
  startExecution(approverId: string, selfApproval: SelfApprovalGround, at: Date): void {
    this.ensureLive();
    this.ensureMayApprove(approverId, selfApproval);
    this.current = {
      ...this.current,
      status: "executing",
      execution: { byStaffId: approverId, since: at },
    };
  }

  /**
   * Le geste a eu lieu : la proposition est validée par qui achève la
   * validation, garde ce que le geste a rendu, et rend ce que sa trace dira.
   *
   * L'auteur qui achève doit avoir le même motif qu'au départ de la
   * validation : la trace le garde.
   *
   * @throws {ProposalClosedError} @throws {ProposalDecidedConcurrentlyError} hors de `executing`.
   * @throws {ProposalSelfApprovalRefusedError} l'auteur, sans motif de se valider.
   */
  approve(
    byStaffId: string,
    adjustment: { readonly id: string; readonly result: GestureResult },
    selfApproval: SelfApprovalGround,
    at: Date,
  ): AdjustmentApproval {
    this.ensureExecuting();
    const ground = this.ensureMayApprove(byStaffId, selfApproval);
    this.current = {
      ...this.current,
      status: "approved",
      execution: null,
      decision: { byStaffId, at, note: null, failureMessage: null },
      adjustmentId: adjustment.id,
      result: adjustment.result,
    };
    return {
      proposalId: this.current.id,
      approvedByStaffId: byStaffId,
      selfApproved: ground !== null,
      selfApprovalGround: ground,
    };
  }

  /** Le propriétaire a refusé le geste : la proposition est close, avec son refus. */
  fail(byStaffId: string, message: string, at: Date): void {
    this.ensureExecuting();
    const failureMessage = message.trim() === "" ? "Le geste a été refusé." : message.trim();
    this.current = {
      ...this.current,
      status: "failed",
      execution: null,
      decision: { byStaffId, at, note: null, failureMessage },
    };
  }

  /** Une panne : la validation n'a pas abouti, la proposition attend de nouveau. */
  backToPending(): void {
    this.ensureExecuting();
    this.current = { ...this.current, status: "pending", execution: null };
  }

  /**
   * @throws {ProposalNoteInvalidError} sans note, ou trop longue.
   * @throws {ProposalRejectedByAuthorError} l'auteur : il retire.
   */
  reject(byStaffId: string, rawNote: string, at: Date): void {
    this.ensurePending();
    const note = rawNote.trim();
    if (note === "") {
      throw new ProposalNoteInvalidError(
        "Un refus demande une note : dites en quelques mots pourquoi cette proposition ne doit pas avoir lieu.",
      );
    }
    if (note.length > ADJUSTMENT_PROPOSAL_NOTE_MAX) {
      throw new ProposalNoteInvalidError(
        `La note d'un refus tient en ${String(ADJUSTMENT_PROPOSAL_NOTE_MAX)} caractères : raccourcissez-la.`,
      );
    }
    if (byStaffId === this.current.proposedByStaffId) {
      throw new ProposalRejectedByAuthorError();
    }
    this.current = {
      ...this.current,
      status: "rejected",
      decision: { byStaffId, at, note, failureMessage: null },
    };
  }

  /** @throws {ProposalWithdrawalRefusedError} un autre que l'auteur. */
  withdraw(byStaffId: string, at: Date): void {
    this.ensurePending();
    if (byStaffId !== this.current.proposedByStaffId) {
      throw new ProposalWithdrawalRefusedError();
    }
    this.current = {
      ...this.current,
      status: "withdrawn",
      decision: { byStaffId, at, note: null, failureMessage: null },
    };
  }

  /**
   * L'auteur ne valide que sur un motif ; rend ce motif, ou `null` pour une
   * autre personne.
   */
  private ensureMayApprove(
    approverId: string,
    selfApproval: SelfApprovalGround,
  ): SelfApprovalReason | null {
    if (approverId !== this.current.proposedByStaffId) {
      return null;
    }
    if (selfApproval === "refused") {
      throw new ProposalSelfApprovalRefusedError();
    }
    return selfApproval;
  }

  /** Vivante : en attente, ou une validation en cours. */
  private ensureLive(): void {
    const { status } = this.current;
    if (status !== "pending" && status !== "executing") {
      throw new ProposalClosedError(status);
    }
  }

  private ensurePending(): void {
    this.ensureLive();
    if (this.current.status === "executing") {
      throw new ProposalExecutingError();
    }
  }

  private ensureExecuting(): void {
    this.ensureLive();
    if (this.current.status === "pending") {
      throw new ProposalExecutingError();
    }
  }
}

/** Le sort d'une proposition close, pour la phrase de son refus. */
export function isClosedProposalStatus(
  status: AdjustmentProposalStatus,
): status is ClosedProposalStatus {
  return status !== "pending" && status !== "executing";
}
