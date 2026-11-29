/**
 * Ce qui a été encaissé par carte sur une commande, en centimes TTC — lu à la
 * position du bloc `payment`, la même que celle du remboursement (une seule
 * arithmétique). `0` sans paiement par carte.
 */
export abstract class CapturedCardReader {
  abstract capturedCentsOf(orderId: string): Promise<number>;
}
