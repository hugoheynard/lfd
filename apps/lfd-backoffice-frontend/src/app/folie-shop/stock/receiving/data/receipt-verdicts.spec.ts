import { describe, expect, it } from 'vitest';

import { queued, READY, RECEIPT } from '../__tests__/receipt-fixture';
import { verdictAtOnce, verdictOnReturn } from './receipt-verdicts';

describe('verdictAtOnce', () => {
  it('reconnaît un SKU annoncé, avec ce qui attend', () => {
    expect(verdictAtOnce('FS-B-S', 'good', RECEIPT, [queued('FS-B-S')])).toEqual({
      tone: 'accepted',
      message: 'FS-B-S : 5 sur 4 pièces.',
    });
  });

  it('refuse à l’oreille un code déjà inconnu, ou un article non annoncé', () => {
    expect(verdictAtOnce('999', 'good', RECEIPT, []).tone).toBe('refused');
    expect(verdictAtOnce('FS-X-L', 'good', RECEIPT, []).tone).toBe('refused');
  });

  it('ne prétend pas connaître un GTIN', () => {
    expect(verdictAtOnce('376', 'good', RECEIPT, [queued('376')]).message).toBe('Lu : 376.');
  });
});

describe('verdictOnReturn', () => {
  it('un code de l’envoi mis de côté sonne ; celui d’un autre poste, non', () => {
    const after = { ...READY, setAside: RECEIPT.setAside };
    const mine = verdictOnReturn(READY, after, [queued('999', 'good', 's9')], new Set());
    expect(mine?.tone).toBe('refused');
    expect(mine?.message).toContain('999');
    expect(verdictOnReturn(READY, after, [queued('1')], new Set())).toBeNull();
  });

  it('une pièce non annoncée sonne, sauf si la lecture l’avait déjà dit', () => {
    const after = { ...READY, unexpected: RECEIPT.unexpected };
    expect(verdictOnReturn(READY, after, [queued('376')], new Set())?.message).toContain('FS-X-L');
    expect(verdictOnReturn(READY, after, [queued('FS-X-L')], new Set(['FS-X-L']))).toBeNull();
  });

  it('nomme l’article d’un GTIN une fois compté, sans sonner une seconde fois', () => {
    const after = {
      ...READY,
      lines: READY.lines.map((row) => (row.id === 'l3' ? { ...row, good: 5, gap: 1 } : row)),
    };
    expect(verdictOnReturn(READY, after, [queued('376')], new Set())).toEqual({
      tone: 'accepted',
      quiet: true,
      message: 'FS-B-S : 5 sur 4 pièces.',
    });
  });
});
