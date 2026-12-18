import type { FolieEventDoorFlaggedPassageView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { flaggedReasons } from './door-labels';

function passage(
  change: Partial<FolieEventDoorFlaggedPassageView>,
): FolieEventDoorFlaggedPassageView {
  return {
    accessId: 'da_1',
    accessLabel: 'Porte B',
    kind: 'ticket_entry',
    outcome: 'duplicate',
    afterService: false,
    deviceAt: '2030-01-10T21:00:00.000Z',
    receivedAt: '2030-01-10T21:01:00.000Z',
    ticket: null,
    ...change,
  };
}

describe('flaggedReasons', () => {
  it('nomme le classement d’un passage signalé', () => {
    expect(flaggedReasons(passage({ outcome: 'cancelled' }))).toEqual(['Billet annulé']);
    expect(flaggedReasons(passage({ outcome: 'foreign' }))).toEqual(['Billet d’ailleurs']);
  });

  it('dit « après le service », seul ou avec le classement', () => {
    expect(flaggedReasons(passage({ kind: 'exit', outcome: 'exit', afterService: true }))).toEqual([
      'Après le service',
    ]);
    expect(flaggedReasons(passage({ outcome: 'unknown', afterService: true }))).toEqual([
      'Inconnu',
      'Après le service',
    ]);
  });
});
