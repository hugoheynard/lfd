import { TestBed } from '@angular/core/testing';
import type { CorrectFolieEventEventPayload, FolieEventEventView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal, venue } from '../__tests__/fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventOrganisationCard } from './event-organisation-card';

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
  const fixture = TestBed.createComponent(EventOrganisationCard);
  fixture.componentRef.setInput('event', event({ ...HELD, ...change }));
  fixture.componentRef.setInput('editable', true);
  fixture.componentRef.setInput('venues', [venue('v_1'), venue('v_2')]);
  fixture.componentRef.setInput('venueEditable', true);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, correct, changed };
}

describe('EventOrganisationCard', () => {
  it('n’envoie que son changement ; le reste de la fiche part tel qu’il est enregistré', async () => {
    const { card, correct, changed } = await render();
    expect(card.canSave()).toBe(false);
    card.venueId.set('v_2');
    card.needsSeatingPlan.set(true);
    await card.save();
    expect(correct).toHaveBeenCalledExactlyOnceWith('ev_1', {
      ...SENT,
      venueId: 'v_2',
      needsSeatingPlan: true,
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('relire l’événement garde la saisie en cours ; un refus aussi', async () => {
    const { fixture, card, root, correct } = await render();
    card.needsSeatingPlan.set(true);
    fixture.componentRef.setInput('event', event({ ...HELD, version: 8, slug: 'autre' }));
    await fixture.whenStable();
    expect(card.needsSeatingPlan()).toBe(true);
    correct.mockRejectedValueOnce(refusal('Lieu archivé.'));
    await card.save();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('archivé');
    expect(card.needsSeatingPlan()).toBe(true);
  });
});
