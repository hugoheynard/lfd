/**
 * Les mots et les périodes du **taux de commandes passées par le flux** (plan
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : la part des commandes servies d'une période qui sont allées
 * au bout sans aucun rattrapage.
 *
 * Un taux ne se lit jamais sans ses comptes, une période non mesurée ne se dit
 * jamais « 100 % », et une période sans commande servie ne se dit jamais
 * « 0 % » : ces trois règles vivent ici, pour que la carte de la page et la
 * tuile du tableau de bord ne puissent pas les dire différemment.
 *
 * Les jours sont des jours civils de Paris (`AAAA-MM-JJ`), et la fin d'une
 * période est exclusive, comme la route les attend.
 */

import { addDays, HANDOVER_ADJUSTMENT_REASON_LABELS, weekdayOf } from '@lfd/contracts';
import {
  type FlowRateCountsView,
  type FlowRateFulfillment,
  type FlowRateSettlement,
  type FlowRateView,
} from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

import { civilDayLabel } from '../../comptabilite/handover-adjustment-wording';

/** Les périodes que l'écran propose. */
export type FlowRatePeriod = 'this-month' | 'last-month' | 'twelve-weeks';

export const FLOW_RATE_PERIOD_OPTIONS: readonly FoldSelectOption<FlowRatePeriod>[] = [
  { value: 'this-month', label: 'Ce mois-ci' },
  { value: 'last-month', label: 'Le mois dernier' },
  { value: 'twelve-weeks', label: 'Les 12 dernières semaines' },
];

const DAYS_PER_WEEK = 7;
/** Les semaines de la période « 12 dernières semaines », la semaine en cours comprise. */
const PERIOD_WEEKS = 12;

/** Une période `[from, to[` de jours civils de Paris. */
export interface FlowRateBounds {
  readonly from: string;
  readonly to: string;
}

/** Le premier jour du mois qui suit celui de `day`. */
function nextMonthStart(day: string): string {
  const [year = 0, month = 1] = day.split('-').map(Number);
  return month === 12 ? `${String(year + 1)}-01-01` : `${String(year)}-${pad(month + 1)}-01`;
}

/** Le premier jour du mois qui précède celui de `day`. */
function previousMonthStart(day: string): string {
  const [year = 0, month = 1] = day.split('-').map(Number);
  return month === 1 ? `${String(year - 1)}-12-01` : `${String(year)}-${pad(month - 1)}-01`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Le lundi de la semaine de `day`. */
function mondayOf(day: string): string {
  // `weekdayOf` : 0 = dimanche … 6 = samedi ; un dimanche est le 7ᵉ jour.
  return addDays(day, -((weekdayOf(day) + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK));
}

/**
 * Les bornes d'une période, vue d'aujourd'hui (`today`, jour de Paris). « Ce
 * mois-ci » couvre le mois entier : le serveur ne compte que les jours passés.
 * « Les 12 dernières semaines » sont celles de la courbe, du lundi au
 * dimanche, la semaine en cours comprise.
 */
export function flowRatePeriodBounds(period: FlowRatePeriod, today: string): FlowRateBounds {
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (period) {
    case 'this-month':
      return { from: monthStart, to: nextMonthStart(today) };
    case 'last-month':
      return { from: previousMonthStart(today), to: monthStart };
    case 'twelve-weeks': {
      const nextMonday = addDays(mondayOf(today), DAYS_PER_WEEK);
      return { from: addDays(nextMonday, -DAYS_PER_WEEK * PERIOD_WEEKS), to: nextMonday };
    }
  }
}

/** Les gestes de rattrapage, comme l'écran les nomme. */
export const FLOW_RATE_GESTURE_LABELS: Readonly<Record<string, string>> = {
  handover_recorded: 'Retrait enregistré après coup',
  stop_handed_over: 'Arrêt\u00a0: remise constatée',
  stop_already_handed_over: 'Arrêt\u00a0: déjà retirée au comptoir',
  stop_brought_back: 'Arrêt\u00a0: rapportée au dépôt',
  stop_order_cancelled: 'Arrêt\u00a0: commande annulée',
};

/**
 * Le libellé d'un geste. Le contrat laisse le code ouvert — un geste neuf
 * apparaît au détail sans que l'écran change : il s'affiche alors par sa
 * valeur brute plutôt que de disparaître.
 */
export function gestureLabel(code: string): string {
  return FLOW_RATE_GESTURE_LABELS[code] ?? code;
}

const REASON_LABELS: Readonly<Record<string, string>> = HANDOVER_ADJUSTMENT_REASON_LABELS;

/** Le libellé d'un motif, ou sa valeur brute quand l'écran ne le connaît pas. */
export function reasonLabel(code: string): string {
  return REASON_LABELS[code] ?? code;
}

export const FLOW_RATE_FULFILLMENT_LABELS: Readonly<Record<FlowRateFulfillment, string>> = {
  pickup: 'Retrait au comptoir',
  delivery: 'Livraison en tournée',
};

export const FLOW_RATE_SETTLEMENT_LABELS: Readonly<Record<FlowRateSettlement, string>> = {
  account: 'Au compte',
  card: 'Carte en ligne',
  shop_till: 'En boutique',
  third_party_app: 'Application tierce',
  billed_outside: 'Facturée hors de l’application',
};

const SETTLEMENT_LABELS: Readonly<Record<string, string>> = FLOW_RATE_SETTLEMENT_LABELS;

/** Le libellé d'un règlement, ou « Réglée hors ligne » quand l'écran ne le connaît pas. */
export function settlementLabel(code: string): string {
  return SETTLEMENT_LABELS[code] ?? 'Réglée hors ligne';
}

/** « 92 % » — ou `null` sans commande servie : jamais un « 0 % » qui n'a rien compté. */
export function rateLabel(rate: number | null): string | null {
  return rate === null ? null : `${String(rate)}\u00a0%`;
}

function counted(count: number, one: string, many: string): string {
  return `${String(count)} ${count > 1 ? many : one}`;
}

/** « 184 commandes servies · 9 rattrapées · 6 en souffrance · 169 passées ». */
export function countsLine(counts: FlowRateCountsView): string {
  return [
    counted(counts.served, 'commande servie', 'commandes servies'),
    counted(counts.adjusted, 'rattrapée', 'rattrapées'),
    `${String(counts.suffering)} en souffrance`,
    counted(counts.passed, 'passée', 'passées'),
  ].join(' · ');
}

/**
 * « Mesuré depuis le 29 novembre 2026 » quand la période commence avant le
 * jour où les rattrapages ont été tracés et a été bornée à lui ; `null` sinon.
 */
export function measuredSinceLabel(view: FlowRateView): string | null {
  if (!view.measured || view.counted === null || view.counted.from <= view.from) {
    return null;
  }
  return `Mesuré depuis le ${civilDayLabel(view.counted.from)}`;
}

/**
 * Les jours réellement comptés, chaque borne en toutes lettres (« du 1er
 * novembre 2026 au 28 novembre 2026 ») : la vue peut les avoir bornés au jour
 * de mesure et à hier, et l'écran dit ce qu'il a compté, pas ce qu'on a
 * demandé. `null` quand aucun jour n'est compté.
 */
export function countedDaysLabel(view: FlowRateView): string | null {
  const window = view.counted;
  if (window === null || window.from >= window.to) {
    return null;
  }
  const last = addDays(window.to, -1);
  return last === window.from
    ? `Commandes du ${civilDayLabel(last)}`
    : `Commandes du ${civilDayLabel(window.from)} au ${civilDayLabel(last)}`;
}

/** La phrase d'une période non mesurée : elle finit avant le jour de mesure. */
export function unmeasuredSentence(view: FlowRateView): string {
  return (
    `Cette période finit avant le ${civilDayLabel(view.measuredFrom)}, jour depuis lequel les ` +
    'rattrapages sont tracés : son taux n’est pas connu.'
  );
}

/** « Semaine du 23 novembre 2026 ». */
export function weekLabel(weekStart: string): string {
  return `Semaine du ${civilDayLabel(weekStart)}`;
}
