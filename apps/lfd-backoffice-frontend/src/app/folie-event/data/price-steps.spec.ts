import { describe, expect, it } from 'vitest';

import { dateStep, rankStep } from '../__tests__/sale-fixtures';
import {
  manualStep,
  NEW_STEP,
  savedStepInputs,
  stepDraftsOf,
  stepInputsOf,
  stepSentence,
} from './price-steps';

const plain = (text: string) => text.replace(/\s/gu, ' ');

describe('price-steps', () => {
  it('une marche se dit en une phrase', () => {
    expect(plain(stepSentence(rankStep('s', 101, 2000)))).toBe('dès le 101e billet : 20,00 €');
    expect(plain(stepSentence(rankStep('s', 1, 2000)))).toBe('dès le 1er billet : 20,00 €');
    expect(plain(stepSentence(dateStep('s', 2500)))).toBe(
      'dès le jeu. 10 janv. 2030 à 22:00 : 25,00 €',
    );
  });

  it('le prix changé à la main ne fait pas partie des marches', () => {
    const ladder = { steps: [rankStep('s_1', 101, 2000), dateStep('m_1', 900, true)] };
    expect(manualStep(ladder)?.id).toBe('m_1');
    expect(stepDraftsOf(ladder).map(({ id }) => id)).toEqual(['s_1']);
    expect(savedStepInputs(ladder)).toEqual([
      { id: 's_1', fromRank: 101, fromAt: null, priceCents: 2000 },
    ]);
  });

  it('seul le seuil choisi part, et une marche incomplète retient tout', () => {
    const draft = { ...NEW_STEP, rank: 50, day: '2030-01-10', time: '22:00', price: '12,50' };
    expect(stepInputsOf([draft])).toEqual([{ fromRank: 50, fromAt: null, priceCents: 1250 }]);
    expect(stepInputsOf([{ ...draft, trigger: 'date' }])).toEqual([
      { fromRank: null, fromAt: { day: '2030-01-10', time: '22:00' }, priceCents: 1250 },
    ]);
    expect(stepInputsOf([draft, { ...draft, price: '' }])).toBeNull();
    expect(stepInputsOf([{ ...draft, rank: 0 }])).toBeNull();
    expect(stepInputsOf([{ ...draft, trigger: 'date', time: '' }])).toBeNull();
  });
});
