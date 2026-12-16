import { describe, expect, it } from 'vitest';

import { ALL_PICKED, PICKING_LIST, PREPARED, queued, SHIPPED } from '../__tests__/transfer-fixture';
import {
  progressRows,
  receivingBlockers,
  sameCounts,
  shippingBlockers,
  stopRows,
  unplacedReadings,
} from './transfer-rows';

const ASIDE = { phase: 'arrival', scanId: 's9', code: '999', binId: null } as const;

describe('les lignes d’un transfert', () => {
  it('une lecture en attente va à son article et à son adresse, pas à une autre', () => {
    const waiting = [queued('FS-A-M', 'bin_g'), queued('376', 'bin_a')];
    expect(progressRows(PREPARED, 'picking', waiting)[0]).toMatchObject({ done: 3, waiting: 1 });
    expect(stopRows(PICKING_LIST, waiting).map((row) => row.waiting)).toEqual([0, 0]);
    expect(stopRows(PICKING_LIST, [queued('FS-A-M', 'bin_a')])[0]?.waiting).toBe(1);
    expect(unplacedReadings(PREPARED, waiting)).toBe(1);
  });

  it('l’expédition attend le prélèvement exact, les lectures du poste et le jour prévu', () => {
    expect(shippingBlockers(ALL_PICKED, null)).toEqual([]);
    expect(shippingBlockers(PREPARED, null).join()).toContain('Pas encore tout pris : FS-A-M');
    const blockers = shippingBlockers(
      {
        ...ALL_PICKED,
        expectedArrivalOn: null,
        unexpected: [{ sku: 'FS-X-L', picked: 1, counted: 0, article: null }],
      },
      '2 lectures attendent.',
    );
    expect(blockers).toHaveLength(3);
    expect(blockers[0]).toBe('2 lectures attendent.');
    expect(blockers.join()).toContain('Pas demandé par ce transfert : FS-X-L');
  });

  it('à l’arrivée, un manque ne retient rien ; un surplus ou un code inconnu, si', () => {
    expect(receivingBlockers(SHIPPED, null)).toEqual([]);
    const [first] = SHIPPED.lines;
    const over = first === undefined ? SHIPPED : { ...SHIPPED, lines: [{ ...first, counted: 6 }] };
    expect(receivingBlockers(over, null).join()).toContain('Compté plus que l’expédié : FS-A-M');
    expect(receivingBlockers({ ...SHIPPED, setAside: [ASIDE] }, null).join()).toContain('999');
    // Un code resté du prélèvement ne concerne pas l'arrivée.
    const old = { ...ASIDE, phase: 'picking' as const };
    expect(receivingBlockers({ ...SHIPPED, setAside: [old] }, null)).toEqual([]);
  });

  it('voit qu’un autre poste a compté', () => {
    expect(sameCounts(PREPARED, { ...PREPARED })).toBe(true);
    expect(sameCounts(PREPARED, ALL_PICKED)).toBe(false);
  });
});
