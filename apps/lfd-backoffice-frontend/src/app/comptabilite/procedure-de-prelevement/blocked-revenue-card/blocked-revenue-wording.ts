import type { BlockedRevenueReasonView, BlockedRevenueStageView } from '@lfd/backoffice-contracts';
import { COLLECTION_EXCLUSION_REASON_LABELS } from '@lfd/backoffice-contracts';

/** Les étapes, dans l'ordre où le serveur les range. */
export const BLOCKED_STAGES: readonly {
  readonly stage: BlockedRevenueStageView;
  readonly title: string;
}[] = [
  { stage: 'not_invoiced', title: 'Pas pu être facturé' },
  { stage: 'not_collectable', title: 'Facturé, mais pas prélevable' },
  { stage: 'upcoming', title: 'À corriger avant la prochaine clôture' },
];

/** Chaque raison, et le geste qui en sort. */
export const BLOCKED_REASON_LABELS: Readonly<Record<BlockedRevenueReasonView, string>> = {
  ...COLLECTION_EXCLUSION_REASON_LABELS,
  payer_incomplete: 'Fiche incomplète — il y manque une mention obligatoire de la facture',
  order_delivery_unknown: 'Aucune date de livraison — la constater sur le bon',
  order_unsettled: 'Bon remis, mais pas encore soldé',
  order_not_pointed: 'Bons à valider — dans Commandes, « À pointer »',
  adjustment_pending: 'Un rattrapage proposé attend sa validation',
  awaiting_remainder: 'En partie livré — se facture au sort du reste',
  retained_at_closure: 'Retenue à sa clôture, plus rien ne la bloque — l’émettre',
};
