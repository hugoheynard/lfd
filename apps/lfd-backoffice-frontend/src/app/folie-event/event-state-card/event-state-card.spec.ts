import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import type { EventMove } from '../data/ticketed-events.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventStateCard } from './event-state-card';

const ORIGIN = { recurringEventId: 'rec_1', day: '2030-01-10', handEdited: false };

async function render(held: FolieEventEventView, canWrite = true, cancelled?: true) {
  const move = vi.fn(async (_id: string, _move: EventMove, _version: number) => undefined);
  const open = vi.fn(() => ({ closed: Promise.resolve(cancelled) }));
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      { provide: TicketedEventsService, useValue: { move } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(EventStateCard);
  fixture.componentRef.setInput('event', held);
  fixture.componentRef.setInput('canWrite', canWrite);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, move, open, changed, notify };
}

const movesOf = async (held: FolieEventEventView, canWrite = true) => {
  TestBed.resetTestingModule();
  const { card } = await render(held, canWrite);
  return card.moves().map(({ move }) => move);
};

describe('EventStateCard', () => {
  it('seuls les gestes possibles selon l’état', async () => {
    expect(await movesOf(event({ status: 'draft' }))).toEqual(['publish']);
    expect(await movesOf(event({ status: 'published' }))).toEqual(['pause', 'withdraw']);
    expect(await movesOf(event({ status: 'paused' }))).toEqual(['resume', 'withdraw']);
    expect(await movesOf(event({ status: 'cancelled' }))).toEqual([]);
    expect(await movesOf(event({ status: 'archived' }))).toEqual(['restore']);
  });

  it('sans droit d’écrire, aucun geste', async () => {
    expect(await movesOf(event({ status: 'draft' }), false)).toEqual([]);
  });

  it('une date de rendez-vous archivée se reprend depuis son calendrier, pas ici', async () => {
    expect(await movesOf(event({ status: 'archived', origin: ORIGIN }))).toEqual([]);
  });

  it('annuler : en ligne ou suspendu seulement ; archiver : un brouillon hors rendez-vous', async () => {
    const { card, fixture } = await render(event({ status: 'published' }));
    expect(card.cancellable()).toBe(true);
    expect(card.archivable()).toBe(false);
    fixture.componentRef.setInput('event', event({ status: 'draft' }));
    expect(card.cancellable()).toBe(false);
    expect(card.archivable()).toBe(true);
    fixture.componentRef.setInput('event', event({ status: 'draft', origin: ORIGIN }));
    expect(card.archivable()).toBe(false);
  });

  it('un geste part avec la version vue, et l’événement est relu', async () => {
    const { card, move, changed, notify } = await render(event({ status: 'draft' }));
    await card.play({ move: 'publish', success: 'Événement publié.' });
    expect(move).toHaveBeenCalledExactlyOnceWith('ev_1', 'publish', 7);
    expect(notify.success).toHaveBeenCalledWith('Événement publié.');
    expect(changed).toHaveBeenCalledOnce();
  });

  it('un refus reste sous les yeux, et l’événement est relu quand même', async () => {
    const { fixture, card, root, move, changed, notify } = await render(event({ status: 'draft' }));
    move.mockRejectedValueOnce(refusal('Il manque une séance et un tarif.'));
    await card.play({ move: 'publish', success: 'Événement publié.' });
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('une séance et un tarif');
    expect(notify.success).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalledOnce();
  });

  it('l’annulation passe par son panneau, et ne relit que si elle a eu lieu', async () => {
    const kept = await render(event({ status: 'published' }));
    await kept.card.cancel();
    expect(kept.open).toHaveBeenCalledOnce();
    expect(kept.changed).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const done = await render(event({ status: 'published' }), true, true);
    await done.card.cancel();
    expect(done.changed).toHaveBeenCalledOnce();
  });
});
