/**
 * **Ce que le pointage répond à la facture** — publié par les rattrapages,
 * lu par l'émission de la facture par période
 * (`plan-pointage-avant-facture.md`, § 28). La règle du propriétaire : la
 * facture ne lit ni `order_pointage`, ni le réglage, ni la trace des
 * rattrapages ; elle demande « lesquels retiennent ma facture ? ».
 *
 * Lu une fois à la préparation pour tous les bons, puis relu sous le verrou
 * des lignes `orders` d'un groupe, juste avant son numéro : pointer prend le
 * même verrou, dans le même ordre.
 */
export abstract class PointageReader {
  /**
   * Parmi ces bons, ceux que le réglage tient d'être pointés et qui ne le
   * sont pas (`heldForPointage`). Vide quand le réglage est absent ou éteint.
   */
  abstract unpointedAmong(orderIds: readonly string[]): Promise<ReadonlySet<string>>;
}
