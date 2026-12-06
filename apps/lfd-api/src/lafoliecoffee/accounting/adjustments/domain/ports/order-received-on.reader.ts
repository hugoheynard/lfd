/**
 * Port **OrderReceivedOnReader** — « cette commande a-t-elle été remise, et
 * quel jour ? ». La date de réception est posée à la première remise et ne
 * bouge plus ; les gestes du livré la demandent.
 */
export abstract class OrderReceivedOnReader {
  /**
   * `AAAA-MM-JJ` ; `null` : jamais remise ; `undefined` : aucune commande sous
   * cet identifiant.
   */
  abstract receivedOn(orderId: string): Promise<string | null | undefined>;
}
