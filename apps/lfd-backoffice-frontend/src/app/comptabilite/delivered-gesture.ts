/**
 * Ce que reçoivent les dialogues des trois gestes d'un bon remis (« Corriger
 * le livré », « Des articles en plus », « Un article remplacé ») : la commande,
 * et le client qui la paie.
 */
export interface DeliveredGestureDialogData {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly payerName: string;
}
