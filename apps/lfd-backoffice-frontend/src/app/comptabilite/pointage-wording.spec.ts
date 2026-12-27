import {
  POINTAGE_GAP_CODES,
  type MonthlyInvoiceReportView,
  type PointageClosureGroupView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  blockersSentence,
  countOf,
  draftMarksOf,
  groupQualifier,
  holdSentence,
  issueOutcomeFor,
  momentLabel,
  modesLabel,
  periodLabel,
  POINTAGE_GAP_LABELS,
  retainedSentence,
} from './pointage-wording';

/**
 * Les mots de la validation avant facture : chaque écart a sa phrase, et une facture retenue dit avant quand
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

  it('un instant se lit à Paris', () => {
    expect(momentLabel(ISSUES_AT)).toBe('29 novembre, 23h55');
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
});

describe('issueOutcomeFor — la facture habituelle et une commande à part', () => {
  const separateOrder = { orderId: 'o9', orderNumber: 'CMD-9' };
  const base = {
    periodClosesAt: CLOSES_AT,
    periodStartsAt: '2026-10-31T23:00:00.000Z',
    periodLabel: 'du 1er au 29 novembre 2026',
    alreadyInvoiced: 0,
    unbillableOrders: 0,
  };
  const issued = { payerCompanyId: 'co_1', number: 'FA-1', issuedOn: '2026-11-29' };
  const blocked = { payerCompanyId: 'co_1', message: 'SIREN manquant.' };
  const done = { issued: true, text: 'Facture FA-1 émise.' };
  const refused = { issued: false, text: 'SIREN manquant.' };

  it('habituelle émise, à part bloquée : chaque ligne dit la sienne', () => {
    const report: MonthlyInvoiceReportView = {
      ...base,
      issued: [issued],
      blocked: [{ ...blocked, separateOrder }],
    };
    expect(issueOutcomeFor(report, 'co_1')).toEqual(done);
    expect(issueOutcomeFor(report, 'co_1', 'o9')).toEqual(refused);
  });

  it('à part émise, habituelle bloquée : l’inverse', () => {
    const report: MonthlyInvoiceReportView = {
      ...base,
      issued: [{ ...issued, separateOrder }],
      blocked: [blocked],
    };
    expect(issueOutcomeFor(report, 'co_1')).toEqual(refused);
    expect(issueOutcomeFor(report, 'co_1', 'o9')).toEqual(done);
  });

  it('absente du rapport : aucune facture émise, même si l’autre est partie', () => {
    const report: MonthlyInvoiceReportView = { ...base, issued: [issued], blocked: [] };
    expect(issueOutcomeFor(report, 'co_1', 'o9')).toMatchObject({ issued: false });
    expect(issueOutcomeFor(report, 'co_1', 'o9').text).toContain('Aucune facture');
  });
});
