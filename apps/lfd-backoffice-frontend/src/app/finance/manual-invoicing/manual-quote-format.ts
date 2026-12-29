import type { ManualInvoiceNoticeState, ManualQuoteState } from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant } from 'fold-ng';

/** Les mots du devis libre, une fois pour ses écrans. */

export const QUOTE_STATE_LABELS: Readonly<Record<ManualQuoteState, string>> = {
  draft: 'Brouillon',
  sent: 'Envoyé',
  invoiced: 'Facturé',
  declined: 'Refusé',
  expired: 'Expiré',
};

export const QUOTE_STATE_VARIANTS: Readonly<Record<ManualQuoteState, FoldBadgeVariant>> = {
  draft: 'neutral',
  sent: 'info',
  invoiced: 'success',
  declined: 'alert',
  expired: 'warning',
};

export const QUOTE_NOTICE_LABELS: Readonly<Record<ManualInvoiceNoticeState, string>> = {
  sent: 'Envoyé',
  held: 'À envoyer (envoi manuel)',
  no_recipient: 'Personne à qui l’envoyer : télécharger le PDF',
  pending: 'Envoi en cours',
};
