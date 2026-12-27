import { localToInstant } from "@lfd/contracts";

import type { BillingCycle } from "./billing-cycle.js";
import type { InvoicingCalendar } from "./invoicing-calendar.js";
import { pendingOrderIsInCycle, type InvoicingProgress } from "./pending-order-cycle.js";

const MIDNIGHT = "00:00";

/**
 * Au-delà, la clôture n'est pas cherchée plus loin : un payeur mensuel parmi
 * des hebdomadaires la trouve en une dizaine de pas.
 */
const CLOSURE_STEPS = 64;

/**
 * **La période de la facture qui prendra un bon soldé et pas encore facturé** :
 * la première clôture de son payeur que `pendingOrderIsInCycle` désigne — la
 * règle du relevé, du tableau des clôtures et de l'émission d'une facture à
 * part. `null` : soldé avant la mise en service (jamais facturé), ou clôture
 * introuvable.
 *
 * @param settledOn `AAAA-MM-JJ`, le jour de Paris de son solde.
 */
export function expectedInvoicePeriodOf(
  settledOn: string,
  payerId: string,
  calendar: InvoicingCalendar,
  progress: InvoicingProgress,
): BillingCycle | null {
  const settledAt = localToInstant(settledOn, MIDNIGHT);
  if (settledAt === null || progress.floorDay === null || settledOn < progress.floorDay) {
    return null;
  }
  const from = Math.max(settledAt.getTime(), progress.lastRunClosure?.getTime() ?? 0);
  let closesAt = calendar.closureAfter(new Date(from));
  for (let step = 0; step < CLOSURE_STEPS; step += 1) {
    if (calendar.closesFor(payerId, closesAt)) {
      const period = calendar.payerPeriodOf(payerId, closesAt);
      if (pendingOrderIsInCycle(settledOn, period, progress)) {
        return period;
      }
    }
    closesAt = calendar.closureAfter(closesAt);
  }
  return null;
}
