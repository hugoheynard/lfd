import type { AdjustmentDraftGesture } from '@lfd/contracts';

/**
 * Ce que reçoivent les dialogues des trois gestes d'un bon remis (« Corriger
 * le livré », « Des articles en plus », « Un article remplacé ») : la commande,
 * et le client qui la paie.
 */
export interface DeliveredGestureDialogData {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly payerName: string;
  /**
   * Les gestes qui ont un brouillon vivant, lus avec l'état de la commande :
   * « Revoir le bon remis » ne lit que ceux-là. Absent : aucun à reprendre.
   */
  readonly draftGestures?: readonly AdjustmentDraftGesture[] | undefined;
}
