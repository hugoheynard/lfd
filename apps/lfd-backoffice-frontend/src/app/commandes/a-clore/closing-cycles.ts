import { addDays, instantToLocal } from '@lfd/contracts';
import type {
  PointageClosureGroupView,
  PointageClosureView,
  PointageOrderView,
} from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant } from 'fold-ng';

import { euros } from '../../comptabilite/invoice-dossier-format';
import {
  blockersSentence,
  countOf,
  modesLabel,
  momentLabel,
  periodLabel,
  POINTAGE_GAP_LABELS,
  retainedSentence,
  settlementLine,
} from '../../comptabilite/pointage-wording';
import { separateOrderMention } from '../separate-invoice';
import { searchClients } from '../../comptabilite/rattrapages/client-search';

/** Les clôtures lues : un mois en arrière pour les retenues, un mois et un jour devant pour la mensuelle. */
const DAYS_BEFORE = 35;
const DAYS_AFTER = 33;

/** La fenêtre demandée au serveur, en jours de Paris `[from, to[`. */
export function closingWindow(today: string): { readonly from: string; readonly to: string } {
  return { from: addDays(today, -DAYS_BEFORE), to: addDays(today, DAYS_AFTER) };
}

/**
 * Les factures d'une clôture passée qui ne sont pas parties. Le serveur en dit
 * `will_leave` quand plus rien ne les retient et que l'émission n'a rien tenté :
 * seule `resumed` veut dire que leurs bons sont facturés.
 */
function unissuedCount(closure: PointageClosureView): number {
  return closure.groups.filter((group) => group.verdict !== 'resumed').length;
}

/**
 * Les cycles qu'on ferme ici : les prochains qui ont des factures, le plus
 * proche d'abord, puis les passés dont une facture n'est pas partie. Aucune
 * facture à venir : la prochaine clôture vide reste, pour dire sa date.
 */
export function closingCycles(
  closures: readonly PointageClosureView[],
): readonly PointageClosureView[] {
  const byDate = [...closures].sort((a, b) => a.closesAt.localeCompare(b.closesAt));
  const ahead = byDate.filter((closure) => !closure.passed);
  const filled = ahead.filter((closure) => closure.groups.length > 0);
  const retained = byDate.filter((closure) => closure.passed && unissuedCount(closure) > 0);
  return [...(filled.length > 0 ? filled : ahead.slice(0, 1)), ...retained];
}

/** « Prochain cycle · 31 décembre », « Retenues · 30 novembre (2) ». */
export function cycleLabel(cycle: PointageClosureView, next: boolean): string {
  const day = momentLabel(cycle.issuesAt).split(',')[0] ?? '';
  if (cycle.passed) return `Retenues · ${day} (${String(unissuedCount(cycle))})`;
  return next ? `Prochain cycle · ${day}` : `Cycle suivant · ${day}`;
}

/** Le mois (`AAAA-MM`) où la facture part : celui dont le calendrier porte ce cycle. */
export function cycleMonth(cycle: PointageClosureView): string {
  return instantToLocal(new Date(cycle.issuesAt)).day.slice(0, 'AAAA-MM'.length);
}

/** Les chiffres d'un cycle, toutes ses factures confondues. */
export interface CycleFigures {
  readonly invoices: number;
  readonly ready: number;
  readonly toValidate: number;
  /** `null` : un serveur plus ancien ne sert pas les montants. */
  readonly total: string | null;
}

export function cycleFigures(cycle: PointageClosureView): CycleFigures {
  const lines = cycle.groups.map((group, index) => invoiceLineOf(cycle, group, index));
  const live = lines.filter((line) => line.state !== 'resumed');
  const amounts = cycle.groups
    .filter((group) => group.verdict !== 'resumed')
    .map((group) => group.totalTtcCents ?? null);
  return {
    invoices: live.length,
    ready: live.filter((line) => line.state === 'ready').length,
    toValidate: live.reduce((total, line) => total + line.validable.length, 0),
    // Un montant manquant rendrait la somme fausse : elle se tait.
    total: amounts.includes(null)
      ? null
      : euros(amounts.reduce<number>((total, cents) => total + (cents ?? 0), 0)),
  };
}

/** « Mensuel · factures émises le 31 décembre, 23h55 ». */
export function cycleSentence(cycle: PointageClosureView): string {
  const rhythms = modesLabel(cycle.modes);
  const when = cycle.passed ? 'Clôture passée le' : 'Factures émises le';
  return [rhythms, `${when} ${momentLabel(cycle.issuesAt)}`]
    .filter((part) => part !== '')
    .join(' · ');
}

/**
 * Où en est une facture :
 * - `ready` — plus rien à faire, elle partira ;
 * - `to_validate` — il ne manque que le dernier regard ;
 * - `blocked` — un écart sur un bon, ou un manque du client ;
 * - `resumed` — ses bons sont partis sur une autre facture.
 */
export type InvoiceState = 'to_validate' | 'blocked' | 'ready' | 'resumed';

const STATE_BADGES: Readonly<
  Record<InvoiceState, { readonly label: string; readonly variant: FoldBadgeVariant }>
> = {
  to_validate: { label: 'À pointer', variant: 'warning' },
  blocked: { label: 'Bloquée', variant: 'alert' },
  ready: { label: 'Prête', variant: 'success' },
  resumed: { label: 'Reprise', variant: 'info' },
};

/** Ce qui demande un geste d'abord. */
const STATE_ORDER: readonly InvoiceState[] = ['blocked', 'to_validate', 'ready', 'resumed'];

/** Un bon sous sa facture. */
export interface ClosingOrderLine {
  readonly order: PointageOrderView;
  readonly orderId: string;
  readonly orderNumber: string;
  /** Le sous-compte qui a commandé ; `null` : le payeur lui-même. */
  readonly site: string | null;
  readonly total: string;
  readonly gaps: readonly string[];
  readonly note: string | null;
  readonly validated: boolean;
  /** Sans écart et pas encore pointé : le serveur refuserait les autres. */
  readonly validable: boolean;
}

/** Une facture du cycle, telle que la table l'écrit. */
export interface ClosingInvoiceLine {
  readonly key: string;
  readonly closesAt: string;
  readonly payerCompanyId: string;
  readonly payerName: string;
  readonly tradeName: string | null;
  readonly settlement: string | null;
  /** « À part : CMD-12 » ; `null` : la facture habituelle du client. */
  readonly separate: string | null;
  /** La commande facturée à part ; `undefined` : la facture habituelle. */
  readonly separateOrderId: string | undefined;
  readonly period: string;
  readonly total: string;
  readonly progress: string;
  readonly state: InvoiceState;
  readonly badge: { readonly label: string; readonly variant: FoldBadgeVariant };
  readonly orders: readonly ClosingOrderLine[];
  readonly validable: readonly ClosingOrderLine[];
  /** Ce qui la bloque ou l'a retenue, en phrases ; vide : rien. */
  readonly reasons: readonly string[];
  /** Pas partie à une clôture passée, et plus rien ne manque : elle peut partir. */
  readonly issuable: boolean;
}

function orderLineOf(order: PointageOrderView): ClosingOrderLine {
  const site = order.site ?? null;
  const note = order.pointage?.note ?? '';
  return {
    order,
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    site: site === null ? null : (site.tradeName ?? site.legalName),
    total: euros(order.totalCents),
    gaps: order.gaps.map((gap) => POINTAGE_GAP_LABELS[gap]),
    note: note === '' ? null : note,
    validated: order.pointage !== null,
    validable: order.pointage === null && order.gaps.length === 0,
  };
}

function byReception(a: PointageOrderView, b: PointageOrderView): number {
  return (
    (a.receivedOn ?? '9999').localeCompare(b.receivedOn ?? '9999') ||
    a.orderNumber.localeCompare(b.orderNumber)
  );
}

function stateOf(
  group: PointageClosureGroupView,
  orders: readonly ClosingOrderLine[],
): InvoiceState {
  if (group.verdict === 'resumed') return 'resumed';
  if (group.payerBlockers.length > 0 || orders.some((order) => order.gaps.length > 0)) {
    return 'blocked';
  }
  return orders.some((order) => order.validable) ? 'to_validate' : 'ready';
}

/** Les phrases sous une facture : ses bons en écart, le client, le refus rangé, puis la date limite d'une retenue. */
function reasonsOf(
  closure: PointageClosureView,
  group: PointageClosureGroupView,
  orders: readonly ClosingOrderLine[],
): readonly string[] {
  const retained = closure.passed && group.verdict === 'retained';
  return [
    ...orders
      .filter((order) => order.gaps.length > 0)
      .map((order) => `${order.orderNumber} : ${order.gaps.join(', ')}`),
    ...group.payerBlockers.map((blocker) => blocker.message),
    ...(group.retainedMessage === null ? [] : [group.retainedMessage]),
    ...(retained ? [retainedSentence(group.retainedUntil, true)] : []),
    ...(retained ? [blockersSentence(group.orderBlockers)].filter((line) => line !== null) : []),
  ];
}

export function invoiceLineOf(
  closure: PointageClosureView,
  group: PointageClosureGroupView,
  index: number,
): ClosingInvoiceLine {
  const orders = [...(group.orders ?? [])].sort(byReception).map(orderLineOf);
  const state = stateOf(group, orders);
  const validated = orders.filter((order) => order.validated).length;
  const cents = group.totalTtcCents ?? null;
  return {
    key: `${group.payerCompanyId}|${group.mandateReference ?? ''}|${group.budgetCommitmentNumber ?? ''}|${group.separateOrder?.orderId ?? ''}|${String(index)}`,
    closesAt: closure.closesAt,
    payerCompanyId: group.payerCompanyId,
    payerName: group.payerName,
    tradeName: group.payerTradeName ?? null,
    settlement: settlementLine(group),
    separate: separateOrderMention(group.separateOrder),
    separateOrderId: group.separateOrder?.orderId,
    period: periodLabel(group.periodStartsAt, closure.closesAt),
    total: cents === null ? '—' : euros(cents),
    progress: `${String(validated)} / ${countOf(orders.length, 'bon pointé', 'bons pointés')}`,
    state,
    badge: STATE_BADGES[state],
    orders,
    validable: orders.filter((order) => order.validable),
    reasons: reasonsOf(closure, group, orders),
    issuable: closure.passed && group.verdict !== 'resumed' && group.toPointCount === 0,
  };
}

/** Les factures d'un cycle qui répondent à la recherche : ce qui demande un geste d'abord. */
export function invoiceLines(
  closure: PointageClosureView,
  search: string,
): readonly ClosingInvoiceLine[] {
  const lines = closure.groups.map((group, index) => invoiceLineOf(closure, group, index));
  return [...searchClients(lines, search, (line) => [line.tradeName, line.payerName])].sort(
    (a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state),
  );
}
