import { describe, expect, it } from 'vitest';

import { COUNT, countLine, queued } from '../__tests__/count-fixture';
import { outOfScope, verdictAtOnce, verdictOnReturn } from './count-verdicts';

const BIN = { id: 'bin_a', code: 'A-03-2' };

describe('verdictAtOnce', () => {
  it('compte à haute voix, lectures en attente comprises', () => {
    const verdict = verdictAtOnce('FS-C', BIN, COUNT, [queued('FS-C')]);
    expect(verdict).toEqual({
      tone: 'accepted',
      message: 'FS-C (A-03-2) : 4 comptées, 5 attendues.',
    });
  });

  it('alerte sur un article d’une autre adresse, un code de côté, et un stock qui a bougé', () => {
    expect(verdictAtOnce('FS-B', BIN, COUNT, []).message).toContain('Pas attendu');
    expect(verdictAtOnce('999', BIN, COUNT, []).message).toContain('non reconnu');
    expect(verdictAtOnce('FS-D', BIN, COUNT, []).message).toContain('a bougé');
    expect(verdictAtOnce('3760', BIN, COUNT, []).tone).toBe('accepted');
  });
});

describe('outOfScope', () => {
  it('n’écarte qu’une référence hors de la liste d’articles', () => {
    const listed = { ...COUNT, scope: { kind: 'items' as const, skus: ['FS-A'] } };
    expect(outOfScope('fs-b', listed)).toBe('FS-B');
    expect(outOfScope('FS-A', listed)).toBeNull();
    expect(outOfScope('3760', listed)).toBeNull();
    expect(outOfScope('FS-B', COUNT)).toBeNull();
  });
});

describe('verdictOnReturn', () => {
  it('précise sans bip ce qui a grandi, et alerte sur ce qui vient d’apparaître', () => {
    const more = {
      ...COUNT,
      lines: COUNT.lines.map((line) => (line.sku === 'FS-C' ? { ...line, counted: 4 } : line)),
    };
    expect(verdictOnReturn(COUNT, more, [queued('3760')], new Set())).toMatchObject({
      tone: 'accepted',
      quiet: true,
    });
    const stray = { ...more, lines: [...more.lines, countLine('FS-Z', 'a', 0, 1)] };
    const sent = [queued('3761')];
    expect(verdictOnReturn(COUNT, stray, sent, new Set())?.message).toContain('FS-Z (A-03-2)');
    expect(verdictOnReturn(COUNT, stray, sent, new Set(['FS-Z']))?.tone).toBe('accepted');
  });

  it('rien n’a changé : rien à dire', () => {
    expect(verdictOnReturn(COUNT, COUNT, [], new Set())).toBeNull();
  });
});
