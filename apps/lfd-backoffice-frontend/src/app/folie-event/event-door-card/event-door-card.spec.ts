import { TestBed } from '@angular/core/testing';
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { doorCounter, event, session, settle } from '../__tests__/fixtures';
import { DoorService } from '../data/door.service';
import { EventDoorCard } from './event-door-card';

async function render(held: FolieEventEventView) {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: DoorService,
        useValue: { counter: vi.fn(async () => doorCounter()), accesses: vi.fn(async () => []) },
      },
      { provide: FoldPanelHostService, useValue: { open: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(EventDoorCard);
  fixture.componentRef.setInput('event', held);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  return { fixture, card: fixture.componentInstance, root: fixture.nativeElement as HTMLElement };
}

describe('EventDoorCard', () => {
  it('une séance seule se choisit toute seule, sans liste', async () => {
    const { card, root } = await render(event({ status: 'published', sessions: [session('s_1')] }));
    expect(card.chosen()?.value).toBe('s_1');
    expect(root.querySelector('fold-listbox')).toBeNull();
    expect(card.openable()).toBe(true);
  });

  it('plusieurs séances : la liste, et le choix suit', async () => {
    const { card, root } = await render(
      event({
        status: 'draft',
        sessions: [session('s_1'), session('s_2', '2030-01-11T21:00:00.000Z')],
      }),
    );
    expect(root.querySelector('fold-listbox')).not.toBeNull();
    card.sessionId.set('s_2');
    expect(card.chosen()?.value).toBe('s_2');
    expect(card.openable()).toBe(false);
  });
});
