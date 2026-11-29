/**
 * **La tournée d'un arrêt**, pour constater après coup un arrêt resté ouvert
 * (`plan-pointage-avant-facture.md`, § 13.2) : la comptabilité ne connaît que
 * l'arrêt. Un port à part de `DeliveryRoundRepository` (ISP) : il ne charge
 * rien, il dit où aller verrouiller.
 */
export abstract class StopRoundLocator {
  /** La tournée de l'arrêt non retiré ; `null` : arrêt inconnu, ou retiré. */
  abstract roundOf(stopId: string): Promise<string | null>;
}
