import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { cancellationPreview, ticketType } from '../__tests__/after-sale-fixtures';
import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { CancelEventPanel } from '../cancel-event-panel/cancel-event-panel';
import { CancelPaidEventPanel } from '../cancel-paid-event-panel/cancel-paid-event-panel';
import { RefundsService } from '../data/refunds.service';
import type { EventMove } from '../data/ticketed-events.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventStateCard } from './event-state-card';

const ORIGIN = { recurringEventId: 'rec_1', day: '2030-01-10', handEdited: false };

async function render(
  held: FolieEventEventView,
  canWrite = true,
  cancelled?: true,
  canRefund = false,
) {
  const preview = vi.fn(async (_id: string) => cancellationPreview());
  const move = vi.fn(async (_id: string, _move: EventMove, _version: number) => undefined);
  const setFeatured = vi.fn(async () => undefined);
  const setSoldOut = vi.fn(async () => undefined);
  const open = vi.fn(() => ({ closed: Promise.resolve(cancelled) }));
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      { provide: TicketedEventsService, useValue: { move, setFeatured, setSoldOut } },
      { provide: RefundsService, useValue: { cancellationPreview: preview } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(EventStateCard);
  fixture.componentRef.setInput('event', held);
  fixture.componentRef.setInput('canWrite', canWrite);
  fixture.componentRef.setInput('canRefund', canRefund);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    card: fixture.componentInstance,
    root,
    move,
    setFeatured,
    setSoldOut,
    open,
    preview,
    changed,
    notify,
  };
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

  it('mettre en avant s’enregistre avec la version vue, et disparaît une fois annulé', async () => {
    const { card, root, setFeatured, changed } = await render(event({ version: 7 }));
    expect(root.querySelector('[data-featured]')).not.toBeNull();
    await card.feature(true);
    expect(setFeatured).toHaveBeenCalledExactlyOnceWith('ev_1', { version: 7, featured: true });
    expect(changed).toHaveBeenCalledOnce();
    TestBed.resetTestingModule();
    const cancelled = await render(event({ status: 'cancelled' }));
    expect(cancelled.root.querySelector('[data-featured]')).toBeNull();
  });

  it('« Complet » s’enregistre avec la version vue, et se retire', async () => {
    const { card, setSoldOut, notify } = await render(event({ version: 7 }));
    await card.declareSoldOut(true);
    expect(setSoldOut).toHaveBeenLastCalledWith('ev_1', { version: 7, soldOut: true });
    await card.declareSoldOut(false);
    expect(setSoldOut).toHaveBeenLastCalledWith('ev_1', { version: 7, soldOut: false });
    expect(notify.success).toHaveBeenLastCalledWith('La vente a repris.');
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

  it('sans le droit de rembourser, un tarif payant retire le bouton et nomme le droit', async () => {
    const held = event({ status: 'paused', ticketTypes: [ticketType(0), ticketType(1250)] });
    const { card, root, open } = await render(held);
    expect(root.querySelector('[data-cancel]')).toBeNull();
    expect(root.querySelector('[data-needs-refunds]')?.textContent).toContain('Remboursements');
    await card.cancel();
    expect(open).not.toHaveBeenCalled();
  });

  it('sans le droit de rembourser, une soirée gratuite garde le panneau simple, sans aperçu', async () => {
    const held = event({ status: 'published', ticketTypes: [ticketType(0)] });
    const { card, open, preview } = await render(held);
    await card.cancel();
    expect(preview).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledExactlyOnceWith(CancelEventPanel, { data: { event: held } });
  });

  it('le droit de rembourser suffit pour annuler une soirée payante, même sans vente', async () => {
    const held = event({ status: 'published', ticketTypes: [ticketType(1250)] });
    const { card, root, open, changed } = await render(held, false, true, true);
    expect(root.querySelector('[data-cancel]')).not.toBeNull();
    await card.cancel();
    expect(open).toHaveBeenCalledExactlyOnceWith(CancelPaidEventPanel, {
      data: { event: held, preview: cancellationPreview() },
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('de l’argent en jeu ouvre le panneau payant, même si plus aucun tarif n’est payant', async () => {
    for (const money of [{ purchases: 1 }, { usedTickets: 1 }, { unfulfilledPurchases: 1 }]) {
      TestBed.resetTestingModule();
      const held = event({ status: 'published', ticketTypes: [ticketType(0)] });
      const { card, open, preview } = await render(held, true, undefined, true);
      const seen = cancellationPreview(money);
      preview.mockResolvedValueOnce(seen);
      await card.cancel();
      expect(open).toHaveBeenCalledExactlyOnceWith(CancelPaidEventPanel, {
        data: { event: held, preview: seen },
      });
    }
  });

  it('rien à rembourser : le panneau simple, ou le droit du programme à demander', async () => {
    const held = event({ status: 'published' });
    const writer = await render(held, true, undefined, true);
    await writer.card.cancel();
    expect(writer.open).toHaveBeenCalledExactlyOnceWith(CancelEventPanel, {
      data: { event: held },
    });
    TestBed.resetTestingModule();
    const refunder = await render(held, false, undefined, true);
    await refunder.card.cancel();
    await refunder.fixture.whenStable();
    expect(refunder.open).not.toHaveBeenCalled();
    expect(refunder.root.querySelector('[data-needs-programme]')?.textContent).toContain(
      'Programme',
    );
  });

  it('un aperçu illisible se dit, et n’ouvre rien', async () => {
    const held = event({ status: 'published', ticketTypes: [ticketType(1250)] });
    const { fixture, card, root, open, preview } = await render(held, true, undefined, true);
    preview.mockRejectedValueOnce(new Error('réseau'));
    await card.cancel();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')).not.toBeNull();
    expect(open).not.toHaveBeenCalled();
  });
});
