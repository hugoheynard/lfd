import { describe, expect, it } from 'vitest';

import { ARTICLE, queued, READY, RECEIPT } from '../__tests__/receipt-fixture';
import {
  gapLabel,
  gapRows,
  receiptRows,
  unplacedReadings,
  validationBlockers,
} from './receipt-rows';

describe('receiptRows', () => {
  it('réunit les commandes d’un article, et garde ce qui attend à part du compté', () => {
    const [row] = receiptRows(RECEIPT, [
      queued('FS-A-M'),
      queued('FS-A-M', 'damaged'),
      queued('3760123456789'),
    ]);
    expect(row).toEqual({
      sku: 'FS-A-M',
      article: ARTICLE,
      expected: 15,
      good: 11,
      damaged: 1,
      gap: -3,
      waitingGood: 1,
      waitingDamaged: 1,
      orders: 'PO-1, PO-2',
    });
  });

  it('compte à part les lectures dont l’article ne se sait qu’au serveur', () => {
    expect(unplacedReadings(RECEIPT, [queued('FS-A-M'), queued('3760123456789')])).toBe(1);
  });

  it('montre les écarts, et l’abîmé d’un article complet', () => {
    expect(gapRows(RECEIPT).map((row) => row.sku)).toEqual(['FS-A-M']);
    expect([gapLabel(0), gapLabel(-1), gapLabel(2)]).toEqual([
      'Complet',
      'Il manque 1 pièce',
      '2 pièces de trop',
    ]);
  });
});

describe('validationBlockers', () => {
  it('rien ne manque : la liste est vide', () => {
    expect(validationBlockers(READY, null)).toEqual([]);
  });

  it('nomme chaque chose qui manque, la file d’abord', () => {
    const blockers = validationBlockers(RECEIPT, '1 lecture attend.');
    expect(blockers[0]).toBe('1 lecture attend.');
    expect(blockers.join(' ')).toContain('FS-X-L');
    expect(blockers.join(' ')).toContain('1 code mis de côté');
    expect(blockers.join(' ')).toContain('USD');
    expect(blockers).toHaveLength(4);
  });

  it('une réception où rien n’est compté ne se valide pas', () => {
    expect(validationBlockers({ ...READY, lines: [] }, null)).toEqual(['Rien n’est compté.']);
  });
});
