import { Injectable } from "@nestjs/common";

import type { IntentRecord } from "../../../../../platform/intent/gesture-intent.js";
import {
  readIntentString,
  type IntentCodec,
} from "../../../../../platform/intent/once-per-intent.js";
import { AdjustmentFourEyesReader } from "../../domain/ports/adjustment-four-eyes.store.js";
import { fourEyesIsOn } from "../../domain/services/review-safeguards.js";
import {
  ApproveProposalCommand,
  type ProposalApproval,
} from "../commands/approve-proposal.command.js";
import { ApproveProposalHandler } from "../commands/approve-proposal.handler.js";

/**
 * Ce qu'un geste d'argent scelle sous l'intention de son auteur : la
 * proposition écrite, et si elle devait s'appliquer. Le choix est scellé avec
 * elle : rejouer le POST suit la même branche, même si le réglage a changé
 * entre-temps.
 */
export interface SealedProposal {
  readonly id: string;
  readonly applies: boolean;
}

/** Ce que le geste rend : la proposition, appliquée ou en attente. */
export interface ProposalOutcome {
  readonly id: string;
  readonly applied: boolean;
  /** La validation qui l'a appliquée ; `null` : elle attend une autre personne. */
  readonly approval: ProposalApproval | null;
}

/**
 * Le codec du geste. Une intention scellée avant le réglage n'a que son `id` :
 * elle a proposé, et se rejoue en proposition.
 */
export const SEALED_PROPOSAL_REPLAY: IntentCodec<SealedProposal> = {
  write: (sealed) => ({ id: sealed.id, applies: sealed.applies }),
  read: (record: IntentRecord, gesture) => ({
    id: readIntentString(record, "id", gesture),
    applies: record["applies"] === true,
  }),
};

/** L'intention de la validation enchaînée, dérivée de celle de l'auteur. */
export function applyIntentOf(intentKey: string): string {
  return `${intentKey}:apply`;
}

/**
 * **Proposer ou appliquer** (`le-pointage-et-les-rattrapages.md`, décidé par
 * Hugo le 2026-12-14). Un geste d'argent ne connaît qu'un chemin d'écriture :
 * il propose, puis — validation à quatre yeux éteinte — se valide lui-même,
 * dans la même requête, par la validation de toujours
 * (`ApproveProposalHandler`, ses trois temps et ses deux issues d'échec) :
 * appelée directement plutôt que par le bus, pour que la validation
 * enchaînée soit typée et se double en test sans cast.
 *
 * Le geste demande {@link applies} AVANT d'écrire, pour ne sonner la cloche
 * « proposition neuve » que s'il propose ; puis {@link conclude} une fois la
 * proposition scellée. La validation enchaînée porte l'intention dérivée
 * ({@link applyIntentOf}) : rejouer le POST de l'auteur rejoue les deux, et
 * une validation déjà faite rend le même résultat.
 */
@Injectable()
export class ProposalOutcomes {
  constructor(
    private readonly fourEyes: AdjustmentFourEyesReader,
    private readonly approver: ApproveProposalHandler,
  ) {}

  /** Vrai : la validation à quatre yeux est éteinte, le geste s'appliquera. */
  async applies(): Promise<boolean> {
    return !fourEyesIsOn(await this.fourEyes.read());
  }

  /**
   * La proposition attend, ou est validée par son auteur.
   *
   * @throws ce que la validation lève : une panne (la proposition attend de
   * nouveau), un refus du propriétaire (elle est close, le brouillon rouvert).
   */
  async conclude(
    sealed: SealedProposal,
    staffUserId: string,
    intentKey: string,
  ): Promise<ProposalOutcome> {
    if (!sealed.applies) {
      return { id: sealed.id, applied: false, approval: null };
    }
    const approval = await this.approver.execute(
      new ApproveProposalCommand(sealed.id, staffUserId, applyIntentOf(intentKey), "four_eyes_off"),
    );
    return { id: sealed.id, applied: true, approval };
  }
}
