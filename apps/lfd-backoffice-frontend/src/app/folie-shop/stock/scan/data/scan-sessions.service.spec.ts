import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ScanSessions } from './scan-sessions.service';
import { AnotherPersonError } from './send-failure';
import { SignedInPerson } from './signed-in-person';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

describe('ScanSessions', () => {
  // Régression : un onglet resté au nom d'Ana envoyait avec le jeton de Bob.
  it('n’envoie rien sous le compte d’une autre personne, et garde la lecture', async () => {
    const assertStill = vi.fn(async (_userId: string): Promise<void> => {
      throw new AnotherPersonError();
    });
    TestBed.configureTestingModule({
      providers: [{ provide: SignedInPerson, useValue: { assertStill } }],
    });
    const send = vi.fn(() => of(undefined));
    const session = await TestBed.inject(ScanSessions).open({
      sessionId: 's',
      user: { id: 'u1', name: 'Ana Petit' },
      send,
      sent: () => undefined,
    });
    await session.record('A', {});
    await tick();
    expect(send).not.toHaveBeenCalled();
    expect(session.waiting()).toHaveLength(1);
    expect(session.state()).toMatchObject({ kind: 'signed_out' });
    assertStill.mockResolvedValue(undefined);
    await session.retry();
    expect(assertStill).toHaveBeenLastCalledWith('u1');
    expect(send).toHaveBeenCalledOnce();
    expect(session.waiting()).toEqual([]);
    session.close();
  });
});
