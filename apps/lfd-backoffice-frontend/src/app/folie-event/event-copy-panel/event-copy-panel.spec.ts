import { TestBed } from '@angular/core/testing';
import type {
  DuplicateFolieEventEventPayload,
  FolieEventEventView,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { company, event, refusal, venue } from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventCopyPanel } from './event-copy-panel';

const SESSION = {
  id: 's_1',
  day: '2030-01-10',
  startTime: '22:00',
  durationMinutes: 300,
  doorsMinutesBefore: 30,
  capacity: 100,
  startsAt: '2030-01-10T21:00:00.000Z',
  endsAt: '2030-01-11T02:00:00.000Z',
  exceedsVenue: false,
};

async function render(held: FolieEventEventView) {
  const duplicate = vi.fn(
    async (_id: string, _payload: DuplicateFolieEventEventPayload, _key: string) => ({
      id: 'ev_copy',
    }),
  );
  const venues = vi.fn(async (_status: string, company: string) => [
    venue(`v_${company}`, company),
  ]);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: FoldPanelRef, useValue: { close } },
      { provide: TicketedEventsService, useValue: { duplicate } },
      { provide: ProgrammeService, useValue: { venues } },
    ],
  });
  const fixture = TestBed.createComponent(EventCopyPanel);
  fixture.componentRef.setInput('data', {
    event: held,
    companies: [company('le_1'), company('le_2'), company('le_old', true)],
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, duplicate, venues, close };
}

describe('EventCopyPanel', () => {
  it('un événement à séances demande le jour de la copie', async () => {
    const { panel } = await render(event({ sessions: [SESSION] }));
    expect(panel.company()).toBe('le_1');
    expect(panel.canSubmit()).toBe(false);
    panel.day.set('2030-02-07');
    expect(panel.canSubmit()).toBe(true);
  });

  it('une société archivée n’est pas une destination', async () => {
    const { panel } = await render(event());
    panel.company.set('le_old');
    expect(panel.canSubmit()).toBe(false);
  });

  it('dans la même société : copie sans lieu choisi, ferme sur l’identifiant', async () => {
    const { panel, duplicate, venues, close } = await render(event({ sessions: [SESSION] }));
    expect(venues).not.toHaveBeenCalled();
    panel.day.set('2030-02-07');
    await panel.submit();
    expect(duplicate).toHaveBeenCalledExactlyOnceWith(
      'ev_1',
      { legalEntityId: 'le_1', day: '2030-02-07', venueId: null },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledExactlyOnceWith('ev_copy');
  });

  it('vers une autre société : ses lieux se chargent, et le jour ne part pas sans séance', async () => {
    const { fixture, panel, duplicate, venues } = await render(event());
    panel.company.set('le_2');
    await fixture.whenStable();
    expect(venues).toHaveBeenCalledWith('active', 'le_2');
    panel.venue.set('v_le_2');
    await panel.submit();
    expect(duplicate).toHaveBeenCalledWith(
      'ev_1',
      { legalEntityId: 'le_2', day: null, venueId: 'v_le_2' },
      expect.any(String),
    );
  });

  it('garde le refus dans le panneau, et la même clé d’intention au réessai', async () => {
    const { fixture, panel, root, duplicate, close } = await render(event());
    duplicate.mockRejectedValueOnce(refusal('Le lieu est archivé.'));
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Le lieu est archivé.');
    expect(close).not.toHaveBeenCalled();
    await panel.submit();
    const [first, second] = duplicate.mock.calls;
    expect(second?.[2]).toBe(first?.[2]);
  });
});
