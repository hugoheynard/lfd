/**
 * Les mots du **pointage avant facture** (plan
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : les écarts d'un bon, le sort d'une facture à sa
 * clôture, le décompte de ce qui reste à pointer, et la phrase d'une facture
 * retenue.
 *
 * Aucune date n'est calculée ici, sauf la fenêtre que l'onglet demande : les
 * clôtures, leur instant d'émission, la date limite d'une facture retenue et
 * le jour d'une reprise arrivent du serveur. Ce fichier ne fait que les DIRE,
 * pour que la liste des clôtures et le panneau du client ne puissent pas les
 * dire différemment.
 */

import {
  addDays,
  ADJUSTMENT_DRAFT_GESTURES,
  BILLING_RHYTHM_KIND_LABELS,
  instantToLocal,
  weekdayOf,
  type AdjustmentDraftGesture,
  type BillingRhythmKind,
} from '@lfd/contracts';
import {
  type MonthlyInvoiceReportView,
  type PointageClosureGroupView,
  type PointageClosureVerdict,
  type PointageGapCode,
  type PointageHoldView,
  type PointageMarkView,
  type PointageOrderBlockerCode,
} from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant } from 'fold-ng';

import { civilDayLabel } from './handover-adjustment-wording';

/** Les écarts d'un bon, comme l'équipe les dit : un bon qui en porte un ne se pointe pas. */
export const POINTAGE_GAP_LABELS: Readonly<Record<PointageGapCode, string>> = {
  unsettled: 'Retiré, mais pas encore soldé',
  awaiting_remainder: 'Un reste est encore à livrer',
  delivery_unknown: 'Aucune date de livraison',
  inconsistent: 'La facture ne sait pas le lire — à signaler à l’équipe technique',
  open_stop: 'Un arrêt de tournée est resté ouvert',
  proposal_pending: 'Un rattrapage proposé attend sa validation',
};

/** Ce qui, sur ses bons, retient une facture. */
export const POINTAGE_ORDER_BLOCKER_LABELS: Readonly<Record<PointageOrderBlockerCode, string>> = {
  order_not_pointed: 'des bons restent à pointer',
  order_unsettled: 'des bons ne sont pas encore soldés',
  order_delivery_unknown: 'des bons n’ont pas de date de livraison',
  adjustment_pending: 'un rattrapage proposé attend sa validation',
};

/** La marque d'un bon qui a un brouillon : elle nomme le geste (Hugo, 2026-12-03). */
export const DRAFT_GESTURE_MARKS: Readonly<Record<AdjustmentDraftGesture, string>> = {
  delivered_correction: 'Brouillon : livré corrigé',
  supplement: 'Brouillon : articles en plus',
  substitution: 'Brouillon : article remplacé',
  delivered_review: 'Brouillon : revue du bon remis',
};

/** Une marque par geste qui a un brouillon, dans l'ordre des gestes ; aucune sans brouillon. */
export function draftMarksOf(gestures: readonly AdjustmentDraftGesture[]): readonly string[] {
  return ADJUSTMENT_DRAFT_GESTURES.filter((gesture) => gestures.includes(gesture)).map(
    (gesture) => DRAFT_GESTURE_MARKS[gesture],
  );
}

/** Un sort tel qu'une pastille le montre. */
export interface VerdictBadge {
  readonly label: string;
  readonly variant: FoldBadgeVariant;
}

/**
 * Le sort d'une facture : « Partira », « Sera retenue » avant la clôture,
 * « Retenue » après, « Reprise le … » quand ses bons ont été facturés depuis.
 */
export function verdictBadge(
  verdict: PointageClosureVerdict,
  passed: boolean,
  resumedOn: string | null,
): VerdictBadge {
  switch (verdict) {
    case 'will_leave':
      return { label: 'Partira', variant: 'success' };
    case 'retained':
      return passed
        ? { label: 'Retenue', variant: 'alert' }
        : { label: 'Sera retenue', variant: 'warning' };
    case 'resumed':
      return {
        label: resumedOn === null ? 'Reprise' : `Reprise le ${civilDayLabel(resumedOn)}`,
        variant: 'info',
      };
  }
}

const WEEKDAYS: readonly string[] = [
  'dimanche',
  'lundi',
  'mardi',
  'mercredi',
  'jeudi',
  'vendredi',
  'samedi',
];

/** « 30 novembre 2026 » → « 30 novembre » : les clôtures listées tiennent dans quelques mois. */
function dayAndMonth(day: string): string {
  return civilDayLabel(day).replace(/\s\d{4}$/, '');
}

/** « 23:55 » → « 23h55 » : l'heure d'émission comme l'équipe l'écrit. */
function shortClock(time: string): string {
  const [hours = '', minutes = ''] = time.split(':');
  return `${String(Number(hours))}h${minutes}`;
}

/** « 30 novembre, 23h55 » — un instant, lu à Paris. */
export function momentLabel(iso: string): string {
  const local = instantToLocal(new Date(iso));
  return `${dayAndMonth(local.day)}, ${shortClock(local.time)}`;
}

/** « Dimanche 30 novembre, 23h55 » — le titre d'une clôture : l'instant où sa facture part. */
export function closureTitle(issuesAt: string): string {
  const local = instantToLocal(new Date(issuesAt));
  const weekday = WEEKDAYS[weekdayOf(local.day)] ?? '';
  const title = `${weekday} ${dayAndMonth(local.day)}, ${shortClock(local.time)}`;
  return title.charAt(0).toUpperCase() + title.slice(1);
}

/** « Mensuel, Hebdomadaire » — les rythmes qui clôturent ici. */
export function modesLabel(modes: readonly BillingRhythmKind[]): string {
  return modes.map((mode) => BILLING_RHYTHM_KIND_LABELS[mode]).join(', ');
}

/** « 1 bon », « 3 bons » ; « 1 client », « 18 clients ». */
export function countOf(count: number, singular: string, plural: string): string {
  return `${String(count)} ${count > 1 ? plural : singular}`;
}

/**
 * Le décompte d'une clôture : « 9 bons à pointer avant le 30 novembre,
 * 23h55 » tant qu'elle n'est pas passée ; passée, il n'y a plus d'« avant ».
 */
export function toPointSentence(toPoint: number, issuesAt: string, passed: boolean): string {
  if (toPoint === 0) {
    return 'Aucun bon à pointer.';
  }
  const count = `${countOf(toPoint, 'bon', 'bons')} à pointer`;
  return passed ? `${count}.` : `${count} avant le ${momentLabel(issuesAt)}.`;
}

/**
 * La phrase d'une facture retenue (§ 28), en rouge sur chaque facture
 * retenue : la date limite est le passage de la clôture suivante du payeur,
 * après laquelle ses livraisons partiraient sur la facture suivante. Avant la
 * clôture, elle dit que la facture SERA retenue si rien ne bouge.
 */
export function retainedSentence(retainedUntil: string | null, passed: boolean): string {
  const deadline =
    retainedUntil === null
      ? 'avant la prochaine clôture de ce client'
      : `avant le ${momentLabel(retainedUntil)}`;
  const head = passed ? 'Facture retenue' : 'Facture retenue si rien ne bouge';
  return `${head} — à émettre ${deadline}, sinon ses livraisons partiront sur la facture suivante.`;
}

/** « Retenue parce que des bons restent à pointer et des bons ne sont pas encore soldés. » */
export function blockersSentence(codes: readonly PointageOrderBlockerCode[]): string | null {
  if (codes.length === 0) {
    return null;
  }
  const parts = codes.map((code) => POINTAGE_ORDER_BLOCKER_LABELS[code]);
  const last = parts.at(-1) ?? '';
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${last}` : last;
  // « Parce qu’un rattrapage… » : le français élide devant une voyelle.
  return /^[aeiouyéh]/i.test(joined) ? `Parce qu’${joined}.` : `Parce que ${joined}.`;
}

/**
 * « du 1er au 30 novembre 2026 » — la période d'une facture : de son début au
 * jour qui précède la clôture (minuit de Paris, exclue).
 */
export function periodLabel(periodStartsAt: string, closesAt: string): string {
  const first = instantToLocal(new Date(periodStartsAt)).day;
  const last = addDays(instantToLocal(new Date(closesAt)).day, -1);
  return `du ${civilDayLabel(first)} au ${civilDayLabel(last)}`;
}

/** Ce qui distingue deux factures d'un même client à la même clôture : le mandat, l'engagement. */
/**
 * Comment la facture se règle, sous le nom du client : « Prélèvement · mandat
 * RUM-1 », « Virement », suivi du numéro d'engagement d'un organisme public.
 * Un prélèvement sans mandat le dit — c'est ce qui le retiendra. Sans moyen
 * connu (une facture reprise depuis), on retombe sur le mandat et
 * l'engagement seuls.
 */
export function settlementLine(group: PointageClosureGroupView): string | null {
  const means = group.collectionMeans ?? null;
  if (means === null) {
    return groupQualifier(group);
  }
  const how =
    means === 'bank_transfer'
      ? 'Virement'
      : `Prélèvement · ${group.mandateReference === null ? 'mandat manquant' : `mandat ${group.mandateReference}`}`;
  return group.budgetCommitmentNumber === null
    ? how
    : `${how} · engagement ${group.budgetCommitmentNumber}`;
}

export function groupQualifier(group: PointageClosureGroupView): string | null {
  const parts = [
    group.mandateReference === null ? null : `mandat ${group.mandateReference}`,
    group.budgetCommitmentNumber === null ? null : `engagement ${group.budgetCommitmentNumber}`,
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? null : parts.join(' · ');
}

/**
 * « Pointé le 28 novembre 2026 à 7 h 12, par vous » : la vue ne nomme pas
 * l'auteur, seulement sa fiche — l'écran ne sait dire que « vous » ou « un
 * membre de l'équipe ».
 */
export function pointedSentence(mark: PointageMarkView, myStaffId: string | null): string {
  const local = instantToLocal(new Date(mark.pointedAt));
  const who = mark.pointedByStaffId === myStaffId ? 'par vous' : 'par un membre de l’équipe';
  return `Pointé le ${civilDayLabel(local.day)} à ${shortClock(local.time)}, ${who}`;
}

/**
 * Le réglage « Le pointage retient la facture », dit en tête de la liste :
 * allumé, depuis quand et ce que ça engage ; éteint (ou jamais posé), que
 * rien n'est retenu.
 */
export function holdSentence(hold: PointageHoldView): string {
  if (!hold.holds || hold.enabledFrom === null) {
    return (
      'Le réglage « Le pointage retient la facture » est éteint : aucune facture n’est retenue ' +
      'faute de pointage.'
    );
  }
  return (
    'Le pointage retient la facture : tout bon soldé qui n’est pas pointé retient la facture de ' +
    'son client, quelle que soit sa date.'
  );
}

/** Ce que le bouton « Émettre » a fait pour CE client, dans le passage de toute la clôture. */
export interface IssueOutcome {
  readonly issued: boolean;
  readonly text: string;
}

/**
 * La réponse de l'émission, lue pour un client : la route émet la clôture
 * entière, et rend ce qu'elle a fait de chaque payeur.
 */
export function issueOutcomeFor(
  report: MonthlyInvoiceReportView,
  payerCompanyId: string,
): IssueOutcome {
  const issued = report.issued.filter((invoice) => invoice.payerCompanyId === payerCompanyId);
  if (issued.length > 0) {
    const numbers = issued.map((invoice) => invoice.number).join(', ');
    return {
      issued: true,
      text: issued.length > 1 ? `Factures ${numbers} émises.` : `Facture ${numbers} émise.`,
    };
  }
  const blocked = report.blocked.find((refusal) => refusal.payerCompanyId === payerCompanyId);
  if (blocked !== undefined) {
    return { issued: false, text: blocked.message };
  }
  return {
    issued: false,
    text: 'Aucune facture n’a été émise pour ce client : relisez la clôture.',
  };
}

/** La fenêtre que la vue « Par clôture » demande, en jours de Paris `[from, to[`. */
export interface ClosuresWindow {
  readonly from: string;
  readonly to: string;
}

/**
 * Cinq semaines en arrière — une facture retenue se règle avant la clôture
 * suivante de son client, au plus un mois plus tard — et neuf en avant.
 */
const WINDOW_DAYS_BEFORE = 35;
const WINDOW_DAYS_AFTER = 63;

/** La fenêtre des clôtures, vue d'aujourd'hui (`today`, jour de Paris). */
export function closuresWindow(today: string): ClosuresWindow {
  return { from: addDays(today, -WINDOW_DAYS_BEFORE), to: addDays(today, WINDOW_DAYS_AFTER) };
}
