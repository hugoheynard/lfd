import { describe, expect, it } from 'vitest';

import { renderFact, type FactInput } from '../render-fact';

/** **Le pointage d'un restaurant** (`in_house_orders.pointed`, plan des commandes à zéro, § 2.7). */

function pointed(payload: Readonly<Record<string, unknown>>): FactInput {
  return {
    type: 'in_house_orders.pointed',
    payload,
    subjectType: 'company',
    subjectId: 'c_resto',
    actorName: 'Colette Martin',
    actorType: 'staff',
  };
}

const sentence = (input: FactInput): string => renderFact(input).sentence.replace(/\s/gu, ' ');

describe('le pointage d’un restaurant (in_house_orders.pointed)', () => {
  it('dit le restaurant, le mois, les commandes et la note', () => {
    expect(
      sentence(
        pointed({
          subjectLabel: 'Le Bistrot',
          month: '2026-03',
          orders: ['ORD-1', 'ORD-2'],
          note: 'vu',
        }),
      ),
    ).toBe(
      'Colette Martin a pointé 2 commande(s) du restaurant « Le Bistrot » pour le mois 2026-03 : ORD-1, ORD-2 — « vu »',
    );
  });

  it('une charge illisible garde une phrase neutre', () => {
    expect(sentence(pointed({}))).toBe('Colette Martin a pointé 0 commande(s) d’un restaurant');
  });
});
