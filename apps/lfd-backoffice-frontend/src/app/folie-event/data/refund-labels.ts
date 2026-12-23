import type {
  FolieEventPurchaseState,
  FolieEventRefundBlock,
  FolieEventRefundWishLapse,
} from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant } from 'fold-ng';

export const PURCHASE_STATE_LABELS: Readonly<Record<FolieEventPurchaseState, string>> = {
  open: 'Pas encore payée',
  paid: 'Payée',
  paid_unfulfilled: 'Payée sans place',
  refunded_by_hand: 'Remboursée à la main',
  refunded: 'Remboursée',
};

export const PURCHASE_STATE_VARIANTS: Readonly<Record<FolieEventPurchaseState, FoldBadgeVariant>> =
  {
    open: 'neutral',
    paid: 'success',
    paid_unfulfilled: 'warning',
    refunded_by_hand: 'neutral',
    refunded: 'neutral',
  };

/** Pourquoi un billet ne se rend pas. */
export const REFUND_BLOCK_LABELS: Readonly<Record<FolieEventRefundBlock, string>> = {
  used: 'Entré à la porte : il ne se rembourse plus.',
  refunded: 'Déjà remboursé.',
  rescheduled: 'Reporté : remboursez le billet réémis, dans cette même commande.',
  transferred:
    'Donné à quelqu’un : remboursez le billet du nouveau porteur, dans cette même commande.',
  resold: 'Revendu à un autre client : la revente rembourse son vendeur elle-même.',
};

/** Pourquoi une demande tomberait. */
export const WISH_LAPSE_LABELS: Readonly<Record<FolieEventRefundWishLapse, string>> = {
  ticket_used: 'le billet est entré à la porte',
  session_started: 'la séance a commencé',
  ticket_refunded: 'le billet est déjà remboursé',
  session_rescheduled: 'la séance a été reportée, le billet réémis se demande à part',
};

/** « 1 commande », « 1 200 commandes ». */
export function counted(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString('fr-FR')} ${count > 1 ? many : one}`;
}
