import { describe, expect, it } from 'vitest';

import { COUNT, FINISHABLE, queued } from '../__tests__/count-fixture';
import {
  countRows,
  countTotals,
  finishBlockers,
  uncountedLabel,
  unplacedReadings,
} from './count-rows';

describe('countRows', () => {
  it('suit les adresses, et dit ce qui attend à la bonne', () => {
    const rows = countRows(COUNT, [queued('FS-A'), queued('FS-A', 'bin_g', 's2')]);
    expect(rows.map(({ binCode, sku }) => `${binCode}/${sku}`)).toEqual([
      'A-03-2/FS-A',
      'A-03-2/FS-C',
      'A-03-2/FS-D',
      'GENERAL/FS-B',
    ]);
    expect(rows.map(({ state }) => state)).toEqual(['counted', 'counted', 'recount', 'todo']);
    expect(rows[0]?.waiting).toBe(1);
    expect(unplacedReadings(COUNT, [queued('FS-A'), queued('3760', 'bin_a', 's2')])).toBe(1);
  });
});

describe('finishBlockers', () => {
  it('retient pour la file, les codes de côté et ce qui a bougé, pas pour le reste à compter', () => {
    const blockers = finishBlockers(COUNT, '1 lecture attend.');
    expect(blockers).toHaveLength(3);
    expect(blockers[2]).toContain('FS-D (A-03-2)');
    expect(finishBlockers(FINISHABLE, null)).toEqual([]);
  });
});

describe('countTotals', () => {
  it('ne compense pas les plus et les moins', () => {
    const totals = countTotals({
      ...COUNT,
      lines: COUNT.lines.map((line) => (line.sku === 'FS-A' ? { ...line, gap: 2 } : line)),
    });
    expect(totals).toMatchObject({ lines: 4, counted: 3, added: 2, removed: 2 });
    expect(uncountedLabel(totals)).toBe('1 ligne, 4 pièces attendues');
  });
});
