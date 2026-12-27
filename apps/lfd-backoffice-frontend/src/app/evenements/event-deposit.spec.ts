import { describe, expect, it } from 'vitest';

import { NO_DEPOSIT, depositDraftOf, depositLabel, depositOf } from './event-deposit';

describe('l’acompte d’un événement', () => {
  it.each([
    ['150', 15_000],
    ['1,15', 115],
    ['19,99', 1_999],
    ['1234,56', 123_456],
  ])('lit « %s » en centimes entiers', (amount, amountCents) => {
    expect(depositOf({ ...NO_DEPOSIT, kind: 'amount', amount })).toEqual({
      kind: 'amount',
      amountCents,
    });
  });

  it.each(['', '0', '12,345', 'abc'])('refuse la somme « %s »', (amount) => {
    expect(depositOf({ ...NO_DEPOSIT, kind: 'amount', amount })).toBeUndefined();
  });

  it.each(['', '0', '101', '12,5', '-3'])('refuse le pourcentage « %s »', (percent) => {
    expect(depositOf({ ...NO_DEPOSIT, kind: 'percent', percent })).toBeUndefined();
  });

  it('admet 1 et 100, et l’absence d’acompte', () => {
    expect(depositOf({ ...NO_DEPOSIT, kind: 'percent', percent: '1' })).toEqual({
      kind: 'percent',
      percent: 1,
    });
    expect(depositOf({ ...NO_DEPOSIT, kind: 'percent', percent: '100' })).toEqual({
      kind: 'percent',
      percent: 100,
    });
    expect(depositOf(NO_DEPOSIT)).toBeNull();
  });

  it('se relit et se nomme', () => {
    const deposit = { kind: 'amount', amountCents: 15_010 } as const;
    expect(depositOf(depositDraftOf(deposit))).toEqual(deposit);
    expect(depositLabel({ kind: 'percent', percent: 30 })).toBe('30 % du total TTC');
  });
});
