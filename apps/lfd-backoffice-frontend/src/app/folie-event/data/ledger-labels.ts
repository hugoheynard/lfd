import type { FolieEventLedgerPendingPieceView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';

/** Le TTC d'une pièce ; un avoir s'écrit en négatif. */
export function pieceAmount({ kind, totalTtcCents }: FolieEventLedgerPendingPieceView): string {
  // `0 - x` et non `-x` : un avoir à zéro s'écrirait « -0,00 € ».
  return formatCents(kind === 'credit_note' ? 0 - totalTtcCents : totalTtcCents);
}

export function pieceKind({ kind }: FolieEventLedgerPendingPieceView): string {
  return kind === 'credit_note' ? 'Avoir' : 'Facture';
}

/** « 1 pièce », « 3 pièces ». */
export function pieceCount(count: number): string {
  return `${String(count)} pièce${count > 1 ? 's' : ''}`;
}
