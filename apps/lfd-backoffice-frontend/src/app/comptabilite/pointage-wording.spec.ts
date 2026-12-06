import {
  POINTAGE_GAP_CODES,
  type MonthlyInvoiceReportView,
  type PointageClosureGroupView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  blockersSentence,
  closuresWindow,
  closureTitle,
  countOf,
  draftMarksOf,
  groupQualifier,
  holdSentence,
  issueOutcomeFor,
  momentLabel,
  modesLabel,
  periodLabel,
  POINTAGE_GAP_LABELS,
  pointedSentence,
  retainedSentence,
  toPointSentence,
  verdictBadge,
} from './pointage-wording';

/**
 * Les mots du pointage : chaque écart a sa phrase, le sort d'une facture se
 * dit selon que sa clôture est passée, et une facture retenue dit avant quand
 * l'émettre. Des jours seulement affichés : aucun n'est comparé à l'horloge.
 */

/** Dimanche 29 novembre 2026, 23h55 à Paris (UTC+1). */
const ISSUES_AT = '2026-11-29T22:55:00.000Z';
/** Lundi 30 novembre 2026, minuit à Paris. */
const CLOSES_AT = '2026-11-29T23:00:00.000Z';

const group = (over: Partial<PointageClosureGroupView> = {}): PointageClosureGroupView => ({
  payerCompanyId: 'co_1',
  payerName: 'Café des Arts',
  mandateReference: null,
  budgetCommitmentNumber: null,
  periodStartsAt: '2026-10-31T23:00:00.000Z',
  orderCount: 3,
  toPointCount: 1,
  verdict: 'retained',
  orderBlockers: ['order_not_pointed'],
  payerBlockers: [],
  periodQuote: false,
  retainedUntil: null,
  resumedOn: null,
  retainedMessage: null,
  ...over,
});

describe('pointage-wording', () => {
  it('chaque écart a sa phrase, sans code technique', () => {
    for (const code of POINTAGE_GAP_CODES) {
      expect(POINTAGE_GAP_LABELS[code]).not.toContain('_');
      expect(POINTAGE_GAP_LABELS[code].length).toBeGreaterThan(0);
    }
  });

  it('le sort se dit selon que la clôture est passée', () => {
    expect(verdictBadge('will_leave', false, null)).toEqual({
      label: 'Partira',
      variant: 'success',
    });
    expect(verdictBadge('retained', false, null)).toEqual({
      label: 'Sera retenue',
      variant: 'warning',
    });
    expect(verdictBadge('retained', true, null)).toEqual({ label: 'Retenue', variant: 'alert' });
    expect(verdictBadge('resumed', true, '2026-12-02').label).toBe('Reprise le 2 décembre 2026');
  });

  it('le titre d’une clôture est l’instant où sa facture part, à Paris', () => {
    expect(closureTitle(ISSUES_AT)).toBe('Dimanche 29 novembre, 23h55');
    expect(momentLabel(ISSUES_AT)).toBe('29 novembre, 23h55');
  });

  it('le décompte dit « avant » tant que la clôture n’est pas passée', () => {
    expect(toPointSentence(9, ISSUES_AT, false)).toBe(
      '9 bons à pointer avant le 29 novembre, 23h55.',
    );
    expect(toPointSentence(1, ISSUES_AT, true)).toBe('1 bon à pointer.');
    expect(toPointSentence(0, ISSUES_AT, false)).toBe('Aucun bon à pointer.');
  });

  it('une facture retenue dit avant quand l’émettre, et ce qui arrive sinon', () => {
    expect(retainedSentence(ISSUES_AT, true)).toBe(
      'Facture retenue — à émettre avant le 29 novembre, 23h55, sinon ses livraisons partiront ' +
        'sur la facture suivante.',
    );
    expect(retainedSentence(null, false)).toContain('Facture retenue si rien ne bouge');
    expect(retainedSentence(null, false)).toContain('avant la prochaine clôture de ce client');
  });

  it('les bloqueurs se lisent en une phrase', () => {
    expect(blockersSentence([])).toBeNull();
    expect(blockersSentence(['order_not_pointed', 'order_unsettled'])).toBe(
      'Parce que des bons restent à pointer et des bons ne sont pas encore soldés.',
    );
    // Une proposition qui attend : le français élide devant « un ».
    expect(blockersSentence(['adjustment_pending'])).toBe(
      'Parce qu’un rattrapage proposé attend sa validation.',
    );
  });

  it('la période va du début au jour qui précède la clôture', () => {
    expect(periodLabel('2026-10-31T23:00:00.000Z', CLOSES_AT)).toBe(
      'du 1er novembre 2026 au 29 novembre 2026',
    );
  });

  it('les rythmes, les comptes et ce qui distingue deux factures', () => {
    expect(modesLabel(['monthly', 'weekly'])).toBe('Mensuel, Hebdomadaire');
    expect(countOf(1, 'bon', 'bons')).toBe('1 bon');
    expect(countOf(3, 'bon', 'bons')).toBe('3 bons');
    expect(groupQualifier(group())).toBeNull();
    expect(
      groupQualifier(group({ mandateReference: 'RUM-1', budgetCommitmentNumber: 'EJ-9' })),
    ).toBe('mandat RUM-1 · engagement EJ-9');
  });

  it('qui a pointé : « vous », sinon un membre de l’équipe', () => {
    const mark = { pointedAt: ISSUES_AT, pointedByStaffId: 'st_1', note: '' };
    expect(pointedSentence(mark, 'st_1')).toBe('Pointé le 29 novembre 2026 à 23h55, par vous');
    expect(pointedSentence(mark, 'st_2')).toContain('par un membre de l’équipe');
  });

  it('allumé, le réglage retient tout bon soldé, quelle que soit sa date ; éteint, rien', () => {
    expect(holdSentence({ holds: true, enabledFrom: ISSUES_AT })).toBe(
      'Le pointage retient la facture : tout bon soldé qui n’est pas pointé retient la facture ' +
        'de son client, quelle que soit sa date.',
    );
    expect(holdSentence({ holds: false, enabledFrom: null })).toContain('est éteint');
  });

  it('l’émission se lit pour un client : émise, refusée, ou rien', () => {
    const report: MonthlyInvoiceReportView = {
      periodClosesAt: CLOSES_AT,
      periodStartsAt: '2026-10-31T23:00:00.000Z',
      periodLabel: 'novembre 2026',
      issued: [{ payerCompanyId: 'co_1', number: 'F-2026-0042', issuedOn: '2026-11-30' }],
      blocked: [{ payerCompanyId: 'co_2', message: 'Des bons restent à pointer.' }],
      alreadyInvoiced: 0,
      unbillableOrders: 0,
    };
    expect(issueOutcomeFor(report, 'co_1')).toEqual({
      issued: true,
      text: 'Facture F-2026-0042 émise.',
    });
    expect(issueOutcomeFor(report, 'co_2')).toEqual({
      issued: false,
      text: 'Des bons restent à pointer.',
    });
    expect(issueOutcomeFor(report, 'co_3').issued).toBe(false);
  });

  it('une marque par geste qui a un brouillon, dans l’ordre des gestes', () => {
    expect(draftMarksOf([])).toEqual([]);
    expect(draftMarksOf(['substitution', 'delivered_correction', 'supplement'])).toEqual([
      'Brouillon : livré corrigé',
      'Brouillon : articles en plus',
      'Brouillon : article remplacé',
    ]);
  });

  it('la fenêtre : cinq semaines en arrière, neuf en avant', () => {
    expect(closuresWindow('2026-11-29')).toEqual({ from: '2026-10-25', to: '2027-01-31' });
  });
});
