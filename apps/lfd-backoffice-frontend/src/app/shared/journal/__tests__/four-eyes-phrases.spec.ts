import { describe, expect, it } from 'vitest';

import { renderFact, type FactInput } from '../render-fact';

/** **La validation à quatre yeux** : son réglage, et la validation par l'auteur qu'elle permet. */

function fact(type: string, payload: Readonly<Record<string, unknown>>): FactInput {
  return {
    type,
    payload,
    subjectType: 'order',
    subjectId: 'o_1',
    actorName: 'Colette Martin',
    actorType: 'staff',
  };
}

const sentence = (input: FactInput): string => renderFact(input).sentence.replace(/\s/gu, ' ');

describe('la validation à quatre yeux', () => {
  it('dit le réglage éteint, puis allumé', () => {
    expect(
      sentence(fact('accounting_settings.four_eyes_set', { from: true, to: false })),
    ).toContain('Colette Martin a éteint « Validation à quatre yeux »');
    expect(sentence(fact('accounting_settings.four_eyes_set', { from: null, to: true }))).toContain(
      'a allumé « Validation à quatre yeux »',
    );
  });

  it('dit une validation par son auteur, réglage éteint', () => {
    const said = sentence(
      fact('accounting_adjustment_proposal.approved', {
        gesture: 'delivered_correction',
        selfApproved: true,
        selfApprovalGround: 'four_eyes_off',
      }),
    );

    expect(said).toContain('validée par son auteur, validation à quatre yeux éteinte');
    expect(said).not.toContain('droit de valider ses propres rattrapages');
  });

  it('un fait sans motif garde la phrase du droit propre', () => {
    expect(
      sentence(
        fact('accounting_adjustment_proposal.approved', {
          gesture: 'delivered_correction',
          selfApproved: true,
        }),
      ),
    ).toContain('droit de valider ses propres rattrapages');
  });
});
