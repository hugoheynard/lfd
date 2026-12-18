import { TestBed } from '@angular/core/testing';
import type { FolieEventSeatsView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settle } from '../__tests__/fixtures';
import { TicketingService } from '../data/ticketing.service';
import { EventSeatsCard, rowOf } from './event-seats-card';

const SEATS: FolieEventSeatsView = {
  sessions: [
    { id: 's_1', startsAt: '2030-01-10T21:00:00.000Z', capacity: 100, taken: 100, remaining: 0 },
  ],
  ticketTypes: [
    { id: 'tt_1', name: { fr: 'Entrée' }, quota: null, taken: 60, remaining: null },
    { id: 'tt_2', name: { fr: 'Carré' }, quota: 40, taken: 40, remaining: 0 },
  ],
};

async function render() {
  const seats = vi.fn(async (_id: string) => SEATS);
  TestBed.configureTestingModule({
    providers: [{ provide: TicketingService, useValue: { seats } }],
  });
  const fixture = TestBed.createComponent(EventSeatsCard);
  fixture.componentRef.setInput('eventId', 'ev_1');
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, seats };
}

describe('EventSeatsCard', () => {
  it('montre une jauge par séance et par tarif', async () => {
    const { root, card } = await render();
    expect(root.querySelectorAll('[data-session]')).toHaveLength(1);
    expect(root.querySelectorAll('[data-ticket-type]')).toHaveLength(2);
    expect(card.sessions()[0]?.summary).toBe('100 données sur 100 · 0 restantes');
    expect(card.ticketTypes()[0]?.summary).toBe('60 données · sans quota propre');
  });

  it('se relit quand la fiche annonce un mouvement de billets', async () => {
    const { fixture, seats } = await render();
    fixture.componentRef.setInput('revision', 1);
    await fixture.whenStable();
    expect(seats).toHaveBeenCalledTimes(2);
  });

  it('un échec de lecture se dit, avec « Réessayer »', async () => {
    const seats = vi.fn(async () => Promise.reject(new Error('réseau')));
    TestBed.configureTestingModule({
      providers: [{ provide: TicketingService, useValue: { seats } }],
    });
    const fixture = TestBed.createComponent(EventSeatsCard);
    fixture.componentRef.setInput('eventId', 'ev_1');
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-retry]')).not.toBeNull();
  });
});

describe('rowOf', () => {
  it('passe à l’orange près du plein, au rouge au plein', () => {
    expect(rowOf('a', 'A', 50, 100, 50).tone).toBe('accent');
    expect(rowOf('a', 'A', 90, 100, 10).tone).toBe('warning');
    expect(rowOf('a', 'A', 100, 100, 0).tone).toBe('alert');
    expect(rowOf('a', 'A', 100, null, null).tone).toBe('accent');
  });
});
