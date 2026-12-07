import type {
  AdjustmentDraftGesture,
  AdjustmentProposalGesture,
  AdjustmentProposalStatus,
} from "@lfd/contracts";

import type { AdjustmentGesture } from "../entities/accounting-adjustment.js";

/** Une ligne du registre (`accounting_adjustment`) : un geste fait. */
export interface LedgerTrailRecord {
  readonly id: string;
  readonly gesture: AdjustmentGesture;
  /** Le motif en toutes lettres, tel que la trace l'a écrit. */
  readonly reason: string;
  readonly staffUserId: string;
  readonly recordedAt: Date;
  /** La proposition validée qui l'a écrite ; `null` pour un geste immédiat. */
  readonly proposalId: string | null;
  readonly approvedByStaffId: string | null;
}

/** Une proposition (`accounting_adjustment_proposal`), quel que soit son sort. */
export interface ProposalTrailRecord {
  readonly id: string;
  readonly gesture: AdjustmentProposalGesture;
  readonly status: AdjustmentProposalStatus;
  /** Le motif en toutes lettres, « Libellé — texte ». */
  readonly reason: string;
  readonly proposedByStaffId: string;
  readonly proposedAt: Date;
  readonly decidedByStaffId: string | null;
  readonly decidedAt: Date | null;
  /** La note d'un refus. */
  readonly decisionNote: string | null;
  /** Le refus du propriétaire d'une proposition échouée. */
  readonly failureMessage: string | null;
}

/** Un brouillon ouvert (`accounting_adjustment_draft`). */
export interface DraftTrailRecord {
  readonly id: string;
  readonly gesture: AdjustmentDraftGesture;
  /** Le motif déjà saisi, en toutes lettres ; `null` tant qu'il n'est pas choisi. */
  readonly reason: string | null;
  readonly updatedByStaffId: string;
  readonly updatedAt: Date;
}

/** Ce que la comptabilité sait des rattrapages d'une commande, table par table. */
export interface OrderAdjustmentTrailRecord {
  readonly ledger: readonly LedgerTrailRecord[];
  readonly proposals: readonly ProposalTrailRecord[];
  readonly drafts: readonly DraftTrailRecord[];
}

/**
 * **Les rattrapages de cette commande**, publiés par la comptabilité, qui
 * tient le registre, les propositions et les brouillons (« le propriétaire
 * parle de ce qui est à lui ») : la fiche de commande du back-office les lit
 * sans toucher à ces tables. Les personnes sont rendues par leur fiche staff,
 * l'appelant les nomme. Un affichage : sans verrou. Séparé des écritures et
 * des autres lectures de la comptabilité (ISP).
 */
export abstract class OrderAdjustmentTrailReader {
  abstract trailOf(orderId: string): Promise<OrderAdjustmentTrailRecord>;
}

/** Aucun rattrapage : une fiche sans comptabilité branchée. */
export class NoOrderAdjustmentTrail extends OrderAdjustmentTrailReader {
  trailOf(): Promise<OrderAdjustmentTrailRecord> {
    return Promise.resolve({ ledger: [], proposals: [], drafts: [] });
  }
}
