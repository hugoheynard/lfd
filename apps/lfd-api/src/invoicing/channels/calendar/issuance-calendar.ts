/**
 * **« Une émission, ou la préparation du lot qui la suit, est-elle en cours
 * ou imminente — et jusqu'à quand ? »** (`plan-conversion-au-back-office.md`,
 * § 5).
 *
 * Le bloc le DÉCLARE : la conversion des pièces v1 refuse d'écrire pendant
 * une émission. Le commerce l'IMPLÉMENTE à partir des clôtures réglées, car
 * c'est lui qui sait quand il facture ; la racine de composition les relie.
 * `invoicing → lafoliecoffee` reste interdit : le bloc ne sait pas qui facture.
 *
 * Une panne (le commerce ne répond pas) se LÈVE, jamais un `null` deviné :
 * l'appelant refuse alors la conversion — fermée par défaut.
 */
export abstract class IssuanceCalendar {
  /**
   * L'instant jusqu'auquel une écriture sur les pièces émises est interdite,
   * ou `null` si rien n'est en cours ni imminent à `now`.
   */
  abstract forbiddenUntil(now: Date): Promise<Date | null>;
}
