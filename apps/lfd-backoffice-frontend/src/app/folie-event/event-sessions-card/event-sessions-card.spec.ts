import { TestBed } from '@angular/core/testing';
import type {
  FolieEventEventView,
  FolieEventSessionView,
  SetFolieEventSessionsPayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal, session, venue } from '../__tests__/fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { RescheduleSessionPanel } from '../reschedule-session-panel/reschedule-session-panel';
import { EventSessionsCard } from './event-sessions-card';

const SESSION: FolieEventSessionView = {
  id: 's_1',
  day: '2030-01-10',
  startTime: '23:00',
  durationMinutes: 240,
  doorsMinutesBefore: 15,
  capacity: 120,
  startsAt: '2030-01-10T22:00:00.000Z',
  endsAt: '2030-01-11T02:00:00.000Z',
  exceedsVenue: false,
};

async function render(held: FolieEventEventView, rescheduled?: true) {
  const open = vi.fn(() => ({ closed: Promise.resolve(rescheduled) }));
  const setSessions = vi.fn(
    async (_id: string, _payload: SetFolieEventSessionsPayload) => undefined,
  );
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: TicketedEventsService, useValue: { setSessions } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(EventSessionsCard);
  fixture.componentRef.setInput('event', held);
  fixture.componentRef.setInput('editable', true);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, setSessions, changed, open };
}

describe('EventSessionsCard', () => {
  it('une séance ajoutée reprend les horaires de la dernière, sans jour ni identifiant', async () => {
    const { card } = await render(event({ sessions: [SESSION] }));
    card.add();
    expect(card.drafts()[1]).toEqual({
      id: null,
      day: '',
      startTime: '23:00',
      endTime: '03:00',
      extraDays: 0,
      doors: 15,
      capacity: 120,
    });
    expect(card.canSave()).toBe(false);
  });

  it('une première séance part des valeurs d’une soirée, et attend ses places', async () => {
    const { card } = await render(event());
    card.add();
    card.set(0, { day: '2030-01-10' });
    expect(card.canSave()).toBe(false);
    card.set(0, { capacity: 80 });
    expect(card.canSave()).toBe(true);
  });

  it('envoie la liste entière, l’identifiant des séances tenues seulement', async () => {
    const { card, setSessions, changed } = await render(event({ sessions: [SESSION] }));
    card.add();
    card.set(1, { day: '2030-01-17', endTime: '00:30', doors: null });
    await card.save();
    expect(setSessions).toHaveBeenCalledExactlyOnceWith('ev_1', {
      version: 7,
      sessions: [
        {
          id: 's_1',
          day: '2030-01-10',
          startTime: '23:00',
          durationMinutes: 240,
          doorsMinutesBefore: 15,
          capacity: 120,
        },
        {
          day: '2030-01-17',
          startTime: '23:00',
          durationMinutes: 90,
          doorsMinutesBefore: 0,
          capacity: 120,
        },
      ],
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('retirer une séance est un changement à enregistrer', async () => {
    const { card } = await render(event({ sessions: [SESSION] }));
    card.remove(0);
    expect(card.drafts()).toEqual([]);
    expect(card.canSave()).toBe(true);
  });

  /** Régression : relire l'événement, même identique, effaçait la saisie en cours des autres cartes. */
  it('relire l’événement sans changement garde la saisie en cours', async () => {
    const { fixture, card } = await render(event({ sessions: [SESSION] }));
    card.set(0, { capacity: 99 });
    fixture.componentRef.setInput('event', event({ sessions: [SESSION] }));
    await fixture.whenStable();
    expect(card.drafts()[0]?.capacity).toBe(99);
  });

  it('garde le refus de l’API sous les yeux', async () => {
    const { fixture, card, root, setSessions } = await render(event({ sessions: [SESSION] }));
    setSessions.mockRejectedValueOnce(refusal('Le lieu ne tient pas 500 personnes.'));
    card.set(0, { capacity: 500 });
    await card.save();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('500 personnes');
    expect(card.drafts()[0]?.capacity).toBe(500);
  });

  it('suspendu, chaque séance enregistrée se reporte, et l’événement n’est relu qu’après', async () => {
    const venues = [venue('v_1')];
    const held = event({ status: 'paused', sessions: [SESSION, session('s_2')] });
    for (const rescheduled of [undefined, true] as const) {
      TestBed.resetTestingModule();
      const { fixture, root, open, changed } = await render(held, rescheduled);
      expect(root.querySelector('[data-reschedule]')).toBeNull();
      fixture.componentRef.setInput('editable', false);
      fixture.componentRef.setInput('reschedulable', true);
      fixture.componentRef.setInput('venues', venues);
      await fixture.whenStable();
      const buttons = root.querySelectorAll<HTMLButtonElement>('[data-reschedule]');
      expect(buttons.length).toBe(2);
      buttons[0]?.click();
      await fixture.whenStable();
      expect(open).toHaveBeenCalledExactlyOnceWith(RescheduleSessionPanel, {
        data: { event: held, session: SESSION, venues },
      });
      expect(changed).toHaveBeenCalledTimes(rescheduled === true ? 1 : 0);
    }
  });

  it('en ligne, dit de suspendre pour reporter une séance', async () => {
    const published = await render(event({ status: 'published', sessions: [SESSION] }));
    expect(published.root.querySelector('[data-pause-first]')?.textContent).toContain('suspendez');
    TestBed.resetTestingModule();
    const draft = await render(event({ sessions: [SESSION] }));
    expect(draft.root.querySelector('[data-pause-first]')).toBeNull();
  });
});
