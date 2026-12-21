import { describe, expect, it } from 'vitest';

import { ledgerSettings } from '../__tests__/fixtures';
import { EMPTY_RATE, ledgerDraftOf, ledgerPayloadOf, ratePercentOf } from './ledger-draft';

describe('ratePercentOf', () => {
  it('lit la virgule française, le point, et le signe %', () => {
    expect(['5,5', '5.5', ' 20 % ', '0'].map(ratePercentOf)).toEqual([5.5, 5.5, 20, 0]);
  });

  it('refuse ce qui n’est pas un pourcentage', () => {
    expect(['', 'vingt', '-5', '5,555', '5,'].map(ratePercentOf)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
  });
});

describe('ledgerDraftOf', () => {
  it('sans réglages, ne propose que les comptes communs', () => {
    expect(ledgerDraftOf(null)).toEqual({
      journalCode: '',
      personAccount: 'FEPART',
      businessAccount: 'FEPRO',
      rates: [EMPTY_RATE],
    });
  });

  it('réunit les deux comptes d’un taux sur une ligne, un compte manquant vide', () => {
    expect(ledgerDraftOf(ledgerSettings()).rates).toEqual([
      { rate: '20', salesAccount: '706200', vatAccount: '' },
      { rate: '5,5', salesAccount: '706055', vatAccount: '445755' },
    ]);
  });
});

describe('ledgerPayloadOf', () => {
  it('rend les réglages lus à l’identique, sans les comptes ni les lignes vides', () => {
    const { journalLocked: _locked, updatedAt: _at, ...settings } = ledgerSettings();
    const draft = ledgerDraftOf(ledgerSettings());
    expect(ledgerPayloadOf({ ...draft, rates: [...draft.rates, EMPTY_RATE] })).toEqual(settings);
  });

  it('attend un journal, et un taux lisible avec au moins un compte', () => {
    const draft = ledgerDraftOf(ledgerSettings());
    expect(ledgerPayloadOf({ ...draft, journalCode: ' ' })).toBeNull();
    const row = { rate: '10', salesAccount: '706100', vatAccount: '' };
    expect(ledgerPayloadOf({ ...draft, rates: [{ ...row, rate: 'dix' }] })).toBeNull();
    expect(ledgerPayloadOf({ ...draft, rates: [{ ...row, salesAccount: '' }] })).toBeNull();
    expect(ledgerPayloadOf({ ...draft, rates: [row] })).not.toBeNull();
  });
});
