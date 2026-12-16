import type {
  FolieShopStockCountStatus,
  FolieShopStockCountValueView,
  FolieShopWriteOffStatus,
  FolieShopWriteOffValueView,
} from '@lfd/backoffice-contracts';

import { articleName } from '../../data/article-name';
import { eurosLabel } from '../../data/stock-euros';
import { signedPieces } from '../../counts/data/count-words';
import { WRITE_OFF_REASON_LABELS } from '../../write-offs/data/write-off-words';

/** Le segment d'adresse qui dit ce qu'on approuve. */
export type ApprovalKind = 'inventaires' | 'pertes';

/** Cette personne peut-elle approuver ? `unknown` : l'API ne nous l'a pas dit. */
export type ApprovalRole = 'involved' | 'other' | 'unknown';

/** Des pièces qui bougeront à l'approbation, et ce qu'elles valent. */
export interface ApprovalRow {
  readonly key: string;
  readonly binCode: string;
  readonly sku: string;
  readonly name: string;
  readonly pieces: number;
  /** « Coût inconnu » quand rien ne dit ce que la pièce vaut. */
  readonly value: string;
}

/** Un inventaire ou une perte, vus de qui l'approuve. */
export interface ApprovalSheet {
  readonly kind: ApprovalKind;
  readonly id: string;
  readonly reference: string;
  readonly locationName: string;
  readonly pending: boolean;
  /** Où il en est, une fois décidé. */
  readonly outcome: string;
  readonly rows: readonly ApprovalRow[];
  readonly total: string;
  readonly hasUnvalued: boolean;
  /** Le motif et la note d'une perte ; `null` pour un inventaire. */
  readonly story: string | null;
}

const UNKNOWN_COST = 'Coût inconnu';

const COUNT_OUTCOMES: Readonly<Record<FolieShopStockCountStatus, string>> = {
  counting: 'Cet inventaire est au comptage : rien à approuver pour l’instant.',
  pending_approval: 'En attente d’approbation.',
  validated: 'Cet inventaire est validé : le stock est corrigé.',
  cancelled: 'Cet inventaire est abandonné : le stock n’a pas changé.',
};

const WRITE_OFF_OUTCOMES: Readonly<Record<FolieShopWriteOffStatus, string>> = {
  pending_approval: 'En attente d’approbation.',
  posted: 'Cette perte est sortie du stock.',
  rejected: 'Cette perte est refusée : le stock n’a pas changé.',
};

export function countSheet(view: FolieShopStockCountValueView): ApprovalSheet {
  return {
    kind: 'inventaires',
    id: view.id,
    reference: view.reference,
    locationName: view.location.name,
    pending: view.status === 'pending_approval',
    outcome: COUNT_OUTCOMES[view.status],
    rows: view.gaps.map((gap) => ({
      key: `${gap.binId}/${gap.sku}`,
      binCode: gap.binCode,
      sku: gap.sku,
      name: articleName(gap.article),
      pieces: gap.delta,
      value: gap.unvalued ? UNKNOWN_COST : eurosLabel(gap.valueMillicents),
    })),
    total: eurosLabel(view.absoluteMillicents),
    hasUnvalued: view.gaps.some(({ unvalued }) => unvalued),
    story: null,
  };
}

export function writeOffSheet(view: FolieShopWriteOffValueView): ApprovalSheet {
  const reason = WRITE_OFF_REASON_LABELS[view.reason];
  return {
    kind: 'pertes',
    id: view.id,
    reference: view.reference,
    locationName: view.location.name,
    pending: view.status === 'pending_approval',
    outcome: WRITE_OFF_OUTCOMES[view.status],
    rows: view.lines.map((line) => ({
      key: `${line.binId}/${line.sku}`,
      binCode: line.binCode,
      sku: line.sku,
      name: articleName(line.article),
      pieces: -line.quantity,
      // Une ligne à zéro porte sur des pièces dont on n'a pas le coût (§ 5.8).
      value: isZero(line.valueMillicents) ? UNKNOWN_COST : eurosLabel(line.valueMillicents),
    })),
    total: eurosLabel(view.totalMillicents),
    hasUnvalued: view.lines.some((line) => isZero(line.valueMillicents)),
    story: view.note === null ? reason : `${reason}. ${view.note}`,
  };
}

/** Les pièces que la personne a relues : si elles changent, elle relit avant d'approuver. */
export function samePieces(shown: ApprovalSheet, fresh: ApprovalSheet): boolean {
  const pieces = ({ pending, rows }: ApprovalSheet): string =>
    JSON.stringify([pending, rows.map((row) => [row.key, row.pieces])]);
  return pieces(shown) === pieces(fresh);
}

export function rowPieces({ pieces }: ApprovalRow): string {
  return signedPieces(pieces);
}

function isZero(millicents: string): boolean {
  return Number(millicents) === 0;
}
