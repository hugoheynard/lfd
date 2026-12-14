import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../notify.service';
import { localInputOf } from '../data/collection-window';
import { CollectionsService } from '../data/collections.service';
import { CollectionWindowCard } from './collection-window-card';

const START = '2026-12-01T09:00:00.000Z';
const END = '2026-12-31T23:00:00.000Z';

async function render(now: number) {
  const schedule = vi.fn(async () => {});
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [CollectionWindowCard],
    providers: [
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
      { provide: CollectionsService, useValue: { schedule } },
    ],
  });
  const fixture = TestBed.createComponent(CollectionWindowCard);
  fixture.componentRef.setInput('collectionId', 'col_1');
  fixture.componentRef.setInput('schedule', { startsAt: START, endsAt: END });
  fixture.componentRef.setInput('editable', true);
  fixture.componentRef.setInput('now', now);
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, card: fixture.componentInstance, schedule };
}

describe('CollectionWindowCard', () => {
  it('dit « programmée » avant le début', async () => {
    const { fixture } = await render(Date.parse(START) - 1);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Programmée');
  });

  it('ouvre le bord d’un champ vidé, et garde l’autre', async () => {
    const { card, schedule } = await render(Date.parse(END));
    expect(card.draftStart()).toBe(localInputOf(START));
    card.draftEnd.set('');
    await card.save();
    expect(schedule).toHaveBeenCalledWith('col_1', { startsAt: START, endsAt: null });
  });
});
