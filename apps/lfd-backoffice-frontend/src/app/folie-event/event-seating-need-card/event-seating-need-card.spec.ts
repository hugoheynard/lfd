import { TestBed } from '@angular/core/testing';
import type { CorrectFolieEventEventPayload, FolieEventEventView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventSeatingNeedCard } from './event-seating-need-card';

const HELD = { title: { fr: 'Fondance', en: 'Fondue' }, slug: 'fondance', version: 7 };
const SENT = {
  version: 7,
  title: { fr: 'Fondance', en: 'Fondue' },
  text: null,
  posterUrl: null,
  slug: 'fondance',
  opensAt: null,
  venueId: 'v_1',
  themeId: null,
};

async function render(change: Partial<FolieEventEventView> = {}) {
  const correct = vi.fn(async (_id: string, _payload: CorrectFolieEventEventPayload) => undefined);
  TestBed.configureTestingModule({
    providers: [notifyDouble().provider, { provide: TicketedEventsService, useValue: { correct } }],
  });
  const fixture = TestBed.createComponent(EventSeatingNeedCard);
  fixture.componentRef.setInput('event', event({ ...HELD, ...change }));
  fixture.componentRef.setInput('editable', true);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, correct, changed };
}

describe('EventSeatingNeedCard', () => {
  it('cocher enregistre, sans toucher au reste de la fiche', async () => {
    const { card, correct, changed } = await render();
    await card.choose(true);
    expect(correct).toHaveBeenCalledExactlyOnceWith('ev_1', { ...SENT, needsSeatingPlan: true });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('un refus se dit, et l’événement est relu', async () => {
    const { fixture, card, root, correct, changed } = await render();
    correct.mockRejectedValueOnce(refusal('Modifié entre-temps.'));
    await card.choose(true);
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('entre-temps');
    expect(changed).toHaveBeenCalledOnce();
  });
});
