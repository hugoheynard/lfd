import { TestBed } from '@angular/core/testing';
import type {
  FolieEventSessionView,
  RescheduleFolieEventSessionPayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal, session, venue } from '../__tests__/fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { RescheduleSessionPanel } from './reschedule-session-panel';

const MOVED = session('s_1');

async function render(sessions: readonly FolieEventSessionView[] = [MOVED]) {
  const reschedule = vi.fn(
    async (_id: string, _sessionId: string, _payload: RescheduleFolieEventSessionPayload) =>
      undefined,
  );
  const close = vi.fn();
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: TicketedEventsService, useValue: { reschedule } },
    ],
  });
  const fixture = TestBed.createComponent(RescheduleSessionPanel);
  fixture.componentRef.setInput('data', {
    event: event({ status: 'paused', version: 9, sessions }),
    session: MOVED,
    venues: [venue('v_1'), venue('v_2')],
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, reschedule, close, notify };
}

describe('RescheduleSessionPanel', () => {
  it('reprend la séance, sauf son jour, et l’attend pour s’envoyer', async () => {
    const { panel, reschedule } = await render();
    expect(panel.draft()).toEqual({
      day: '',
      startTime: '22:00',
      endTime: '02:00',
      extraDays: 0,
      doors: 30,
      capacity: 100,
      venueId: 'v_1',
    });
    expect(panel.canSubmit()).toBe(false);
    await panel.submit();
    expect(reschedule).not.toHaveBeenCalled();
    panel.set({ day: '2030-02-14' });
    expect(panel.canSubmit()).toBe(true);
  });

  it('seule séance : le nouveau lieu part avec la version vue, et le panneau ferme sur true', async () => {
    const { panel, root, reschedule, close, notify } = await render();
    expect(root.querySelector('fold-listbox')).not.toBeNull();
    panel.set({ day: '2030-02-14', endTime: '23:30', doors: null, capacity: 80, venueId: 'v_2' });
    await panel.submit();
    expect(reschedule).toHaveBeenCalledExactlyOnceWith('ev_1', 's_1', {
      version: 9,
      session: {
        day: '2030-02-14',
        startTime: '22:00',
        durationMinutes: 90,
        doorsMinutesBefore: 0,
        capacity: 80,
      },
      venueId: 'v_2',
    });
    expect(notify.success).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('plusieurs séances : le lieu ne se change pas, et le lieu actuel part', async () => {
    const { panel, root, reschedule } = await render([MOVED, session('s_2')]);
    expect(root.querySelector('fold-listbox')).toBeNull();
    expect(root.querySelector('[data-venue-kept]')?.textContent).toContain('Lieu v_1');
    panel.set({ day: '2030-02-14', venueId: 'v_2' });
    await panel.submit();
    expect(reschedule.mock.calls[0]?.[2].venueId).toBe('v_1');
  });

  it('garde le refus de l’API dans le panneau, et la saisie', async () => {
    const { fixture, panel, root, reschedule, close } = await render();
    reschedule.mockRejectedValueOnce(refusal('Cette séance a déjà commencé.'));
    panel.set({ day: '2030-02-14' });
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('déjà commencé');
    expect(panel.draft().day).toBe('2030-02-14');
    expect(close).not.toHaveBeenCalled();
  });
});
