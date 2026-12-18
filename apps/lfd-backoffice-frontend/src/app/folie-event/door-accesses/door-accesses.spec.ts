import { TestBed } from '@angular/core/testing';
import type { FolieEventDoorAccessView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { doorAccess, refusal, settle } from '../__tests__/fixtures';
import { DoorService } from '../data/door.service';
import { DoorAccesses, rowOf } from './door-accesses';

async function render(
  held: readonly FolieEventDoorAccessView[] = [doorAccess()],
  { canWrite = true, openable = true, closed = true as true | undefined } = {},
  revoke = vi.fn(async (_id: string) => undefined),
) {
  const accesses = vi.fn(async (_id: string) => held);
  const open = vi.fn(() => ({ closed: Promise.resolve(closed) }));
  TestBed.configureTestingModule({
    providers: [
      { provide: DoorService, useValue: { accesses, revoke } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(DoorAccesses);
  fixture.componentRef.setInput('sessionId', 's_1');
  fixture.componentRef.setInput('sessionLabel', 'ven. 10 janv.');
  fixture.componentRef.setInput('canWrite', canWrite);
  fixture.componentRef.setInput('openable', openable);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, list: fixture.componentInstance, root, accesses, open, revoke };
}

describe('DoorAccesses', () => {
  it('liste les accès avec leur état', async () => {
    const { root } = await render([
      doorAccess(),
      doorAccess({ id: 'da_2', state: 'revoked', revokedAt: '2030-01-10T22:00:00.000Z' }),
    ]);
    expect(root.querySelectorAll('[data-access]')).toHaveLength(2);
    expect(root.textContent).toContain('Ouvert');
    expect(root.textContent).toContain('Coupé');
    expect(root.querySelectorAll('[data-revoke]')).toHaveLength(1);
  });

  it('sans le droit d’écrire, ni ouvrir ni couper', async () => {
    const { root } = await render([doorAccess()], { canWrite: false });
    expect(root.querySelector('[data-open]')).toBeNull();
    expect(root.querySelector('[data-revoke]')).toBeNull();
  });

  it('un événement qui n’est pas en ligne n’ouvre pas d’accès', async () => {
    const { root } = await render([], { openable: false });
    expect(root.querySelector('[data-open]')).toBeNull();
  });

  it('un accès ouvert relit la liste', async () => {
    const { list, open, accesses } = await render([]);
    await list.open();
    expect(open).toHaveBeenCalledOnce();
    expect(accesses).toHaveBeenCalledTimes(2);
  });

  it('couper envoie, puis relit ; un refus se dit', async () => {
    const { list, revoke, accesses } = await render();
    await list.revoke(doorAccess());
    expect(revoke).toHaveBeenCalledWith('da_1');
    expect(accesses).toHaveBeenCalledTimes(2);
    TestBed.resetTestingModule();
    const refused = await render(
      [doorAccess()],
      {},
      vi.fn(async () => Promise.reject(refusal('Accès introuvable.'))),
    );
    await refused.list.revoke(doorAccess());
    await refused.fixture.whenStable();
    expect(refused.root.querySelector('[data-refusal]')?.textContent).toContain(
      'Accès introuvable.',
    );
  });
});

describe('rowOf', () => {
  it('ne propose de couper qu’un accès en attente ou ouvert', () => {
    expect(rowOf(doorAccess({ state: 'pending', openedAt: null }), true).revocable).toBe(true);
    expect(rowOf(doorAccess({ state: 'expired' }), true).revocable).toBe(false);
    expect(rowOf(doorAccess(), false).revocable).toBe(false);
  });
});
