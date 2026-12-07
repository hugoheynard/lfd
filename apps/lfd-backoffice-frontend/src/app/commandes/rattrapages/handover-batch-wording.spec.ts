import { describe, expect, it } from 'vitest';

import { batchGestureLabel, batchSummary, chunksOf } from './handover-batch-wording';

describe('handover-batch-wording', () => {
  it('le libellé suit la sélection', () => {
    expect(batchGestureLabel(['pickup', 'pickup'])).toBe('Enregistrer le retrait');
    expect(batchGestureLabel(['delivery'])).toBe('Enregistrer la livraison');
    expect(batchGestureLabel(['pickup', 'delivery'])).toBe(
      'Enregistrer le retrait et la livraison',
    );
  });

  it('découpe en tranches dans l’ordre', () => {
    expect(chunksOf([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunksOf([], 50)).toEqual([]);
  });

  it('le résumé dit les enregistrées, les refusées et celles en cours', () => {
    expect(
      batchSummary([
        { orderId: 'a', outcome: 'recorded', adjustmentId: 'x' },
        { orderId: 'b', outcome: 'recorded', adjustmentId: 'y' },
        { orderId: 'c', outcome: 'refused', message: 'Non réglée.' },
      ]),
    ).toBe('2 commandes enregistrées. 1 refusée : voir sous la ligne.');
    expect(batchSummary([{ orderId: 'a', outcome: 'in_flight' }])).toBe(
      'Aucune commande enregistrée. 1 déjà en cours d’enregistrement par un autre geste.',
    );
  });
});
