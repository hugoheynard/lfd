import type { InvoicingCalendar } from "./invoicing-calendar.js";
import { invoicingMomentOf } from "./invoicing-closures.js";

/**
 * **Pas de rattrapage de l'avant-allumage.** Parmi les clôtures que le
 * passage tenterait, ne garde que celles dont l'émission (la veille à 23h55,
 * heure de Paris) tombe strictement APRÈS l'allumage : allumé à 23h50 la
 * veille d'une clôture, elle part à 23h55 ; allumé à 23h56, elle reste au
 * bouton, à ce passage comme aux suivants.
 *
 * Un filtre et non une borne passée à `closuresToAttempt` : celui-ci rend la
 * clôture courante dès que la borne l'atteint, et la dernière clôture d'avant
 * l'allumage partirait au premier passage.
 */
export function attemptableAfterEnabling(closures: readonly Date[], since: Date): readonly Date[] {
  return closures.filter((closesAt) => invoicingMomentOf(closesAt).getTime() > since.getTime());
}

/**
 * **La prochaine émission** que l'automatisme ferait s'il était allumé à
 * `now` : le 23h55 de la première clôture du calendrier dont l'émission tombe
 * après `now`. Entre 23h55 et minuit, la clôture de minuit est déjà passée
 * pour lui : c'est la suivante.
 */
export function nextInvoicingMoment(calendar: InvoicingCalendar, now: Date): Date {
  let closesAt = calendar.closureAfter(now);
  let moment = invoicingMomentOf(closesAt);
  while (moment.getTime() <= now.getTime()) {
    closesAt = calendar.closureAfter(closesAt);
    moment = invoicingMomentOf(closesAt);
  }
  return moment;
}
