import { describe, expect, it } from 'vitest';

import { ALL_PICKED, PREPARED, queued } from '../__tests__/transfer-fixture';
import { verdictAtOnce, verdictOnReturn } from './transfer-verdicts';

describe('la réponse à une lecture', () => {
  it('dit tout de suite où en est l’article, et alerte au-delà du demandé', () => {
    expect(verdictAtOnce('FS-A-M', 'picking', PREPARED, [queued('FS-A-M')])).toEqual({
      tone: 'accepted',
      message: 'FS-A-M : 4 sur 5 pièces.',
    });
    expect(verdictAtOnce('FS-B-S', 'picking', PREPARED, [queued('FS-B-S')])).toMatchObject({
      tone: 'refused',
      message: expect.stringContaining('3 sur 2 pièces. C’est trop'),
    });
    expect(verdictAtOnce('376', 'picking', PREPARED, [queued('376')]).message).toBe('Lu : 376.');
  });

  it('au retour du serveur, nomme ce qui a avancé, sans sonner deux fois', () => {
    const verdict = verdictOnReturn('picking', PREPARED, ALL_PICKED, [queued('376')], new Set());
    expect(verdict).toEqual({ tone: 'accepted', quiet: true, message: 'FS-A-M : 5 sur 5 pièces.' });
  });

  it('au retour, alerte d’un code inconnu et d’un article non demandé, une seule fois', () => {
    const after = {
      ...PREPARED,
      unexpected: [{ sku: 'FS-X-L', picked: 1, counted: 0, article: null }],
      setAside: [{ phase: 'picking' as const, scanId: 'scan_999', code: '999', binId: 'bin_a' }],
    };
    const sent = [queued('999'), queued('FS-X-L')];
    const verdict = verdictOnReturn('picking', PREPARED, after, sent, new Set());
    expect(verdict?.tone).toBe('refused');
    expect(verdict?.message).toContain('Code non reconnu : 999');
    expect(verdict?.message).toContain('Pas demandé par ce transfert : FS-X-L');
    expect(
      verdictOnReturn('picking', PREPARED, after, sent, new Set(['999', 'FS-X-L'])),
    ).toBeNull();
  });
});
