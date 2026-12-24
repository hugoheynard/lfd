import { TestBed } from '@angular/core/testing';
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import {
  event,
  notifyDouble,
  permissions,
  recurring,
  session,
  settle,
} from '../__tests__/fixtures';
import { DoorApp } from '../data/door-app';
import { DoorService } from '../data/door.service';
import { RecurringEventsService } from '../data/recurring-events.service';
import { TicketingService } from '../data/ticketing.service';
import { EventBand } from './event-band';

const SESSION = {
  ...session('s_1'),
  day: '2027-01-05',
  startsAt: '2027-01-05T18:30:00.000Z',
  endsAt: '2027-01-05T22:30:00.000Z',
};
const held = (change: Partial<FolieEventEventView> = {}) =>
  event({ status: 'published', sessions: [SESSION], ...change });

async function render(shown = held(), now = '2027-01-05T08:00:00Z', taken = 30) {
  const seats = vi.fn(async () => ({
    sessions: [{ id: 's_1', startsAt: SESSION.startsAt, capacity: 120, taken, remaining: 90 }],
    ticketTypes: [],
  }));
  const one = vi.fn(async () => recurring());
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      permissions('folie_event_programme:read', 'folie_event_door:write'),
      { provide: TicketingService, useValue: { seats } },
      provideRouter([]),
      { provide: RecurringEventsService, useValue: { one } },
      { provide: DoorService, useValue: {} },
      { provide: DoorApp, useValue: { available: true, open: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(EventBand);
  fixture.componentRef.setInput('event', shown);
  fixture.componentRef.setInput('company', 'Crazeativity');
  fixture.componentRef.setInput('now', Date.parse(now));
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement, seats };
}

describe('EventBand', () => {
  it('le jour même : quand, combien de places, et « Scanner »', async () => {
    const { root } = await render();
    expect(root.querySelector('h1')?.textContent).toBe('Soirée');
    expect(root.textContent).toContain('Ce soir, 19:30');
    expect(root.textContent).toContain('30 / 120 places');
    expect(root.querySelector('[data-scan]')).not.toBeNull();
  });

  it('fini : il le dit, sans « Scanner » ; un brouillon n’a pas de remplissage', async () => {
    const over = await render(held(), SESSION.endsAt);
    expect(over.root.textContent).toContain('Terminé');
    expect(over.root.querySelector('[data-scan]')).toBeNull();
    TestBed.resetTestingModule();
    const draft = await render(held({ status: 'draft' }));
    expect(draft.root.querySelector('[data-filling]')).toBeNull();
  });

  it('« Complet », déclaré ou rempli', async () => {
    expect((await render()).root.textContent).not.toContain('Complet');
    TestBed.resetTestingModule();
    expect((await render(held({ soldOut: true }))).root.textContent).toContain('Complet');
    TestBed.resetTestingModule();
    expect((await render(held(), undefined, 120)).root.textContent).toContain('Complet');
  });

  it('dit si la date suit encore son événement récurrent, et y mène', async () => {
    const origin = { recurringEventId: 'rec_1', day: '2027-01-05', handEdited: false };
    const { root } = await render(held({ origin }));
    const mark = root.querySelector('[data-origin]');
    expect(mark?.textContent).toContain('Détachée de');
    expect(mark?.textContent).toContain(recurring().title.fr);
    expect(mark?.textContent).toContain('elle est publiée');
    expect(mark?.querySelector('a')?.getAttribute('href')).toBe('/folie-event/rendez-vous/rec_1');
    TestBed.resetTestingModule();
    expect((await render()).root.querySelector('[data-origin]')).toBeNull();
  });

  it('relit les places quand les billets ont bougé, et se passe d’elles en cas d’échec', async () => {
    const { fixture, root, seats } = await render();
    seats.mockRejectedValueOnce(new Error('réseau'));
    fixture.componentRef.setInput('revision', 1);
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
    expect(seats).toHaveBeenCalledTimes(2);
    expect(root.querySelector('[data-filling]')).toBeNull();
    expect(root.textContent).toContain('Ce soir');
  });
});
