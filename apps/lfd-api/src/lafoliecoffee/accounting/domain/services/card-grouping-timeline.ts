import type { AppendOnlyStamp } from "../entities/billing-gesture.js";
import { DEFAULT_CARD_GROUPING, type CardGrouping } from "../value-objects/card-grouping.js";
import type { BillingCycle } from "./billing-cycle.js";
import type { InvoicingCalendar } from "./invoicing-calendar.js";
import { closureAfter } from "./invoicing-closures.js";
import { settledDayStart } from "./settled-day.js";

/** Un segment du réglage de facture carte d'un payeur, vivant ou annulé. */
export interface PayerCardGroupingEntry extends AppendOnlyStamp {
  readonly grouping: CardGrouping;
  readonly reason: string;
}

/** Le réglage qui fait foi à un instant, et depuis quand (`null` = défaut, jamais changé). */
export interface CardGroupingInForce {
  readonly grouping: CardGrouping;
  readonly since: Date | null;
}

/**
 * **La facture des paiements par carte d'un payeur à `instant`**
 * (`plan-facture-carte-regroupee.md`, § 3.1) — le dernier segment vivant qui
 * a pris effet à `instant` ou avant ; sans lui, une facture par commande.
 *
 * Lu au DÉBUT de la période du payeur qui contient le jour de solde d'une
 * commande, c'est le régime de toute la période : un segment prend toujours
 * effet à une clôture du payeur. Les deux côtés — la facture par commande et
 * la facture regroupée — lisent cette même date, et ne peuvent donc pas se
 * renvoyer une commande.
 */
export function cardGroupingAt(
  entries: readonly PayerCardGroupingEntry[],
  instant: Date,
): CardGroupingInForce {
  const inForce = entries
    .filter((entry) => entry.cancelledAt === null && entry.effectiveFrom <= instant)
    .sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime())
    .at(-1);
  return inForce === undefined
    ? { grouping: DEFAULT_CARD_GROUPING, since: null }
    : { grouping: inForce.grouping, since: inForce.effectiveFrom };
}

/**
 * **La période regroupée d'un payeur qui se ferme à `closesAt`**
 * (`plan-facture-carte-regroupee.md`, § 3.1, § 3.4) : sa période
 * `[début, clôture[`, si le réglage en vigueur à son DÉBUT est `per_period`
 * et que l'instant est une clôture connue de ce payeur ; `null` sinon — la
 * facture regroupée ne court pas sur elle. L'émission de la clôture et le
 * verdict de la commande lisent tous deux cette fonction.
 */
export function cardGroupedPeriodClosingAt(
  entries: readonly PayerCardGroupingEntry[],
  calendar: InvoicingCalendar,
  payerCompanyId: string,
  closesAt: Date,
): BillingCycle | null {
  if (!calendar.closesFor(payerCompanyId, closesAt)) {
    return null;
  }
  const period = calendar.payerPeriodOf(payerCompanyId, closesAt);
  return cardGroupingAt(entries, period.startsAt).grouping === "per_period" ? period : null;
}

/**
 * **La période regroupée qui contient le jour de solde d'une commande** — la
 * clôture du payeur qui suit le début de ce jour, lue par
 * {@link cardGroupedPeriodClosingAt}. `null` : la commande a sa facture seule.
 */
export function cardGroupedPeriodContaining(
  entries: readonly PayerCardGroupingEntry[],
  calendar: InvoicingCalendar,
  payerCompanyId: string,
  settledOn: string,
): BillingCycle | null {
  const closesAt = closureAfter(settledDayStart(settledOn), calendar.timelineOf(payerCompanyId));
  return cardGroupedPeriodClosingAt(entries, calendar, payerCompanyId, closesAt);
}
