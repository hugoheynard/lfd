import { TestBed } from '@angular/core/testing';
import type {
  FolieEventEventView,
  FolieEventResaleSettings,
  SetFolieEventResalePayload,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventResaleCard } from './event-resale-card';

const OPEN: FolieEventResaleSettings = {
  price: 'paid',
  opens: 'sold_out',
  closesMinutesBefore: 120,
  feeCents: 150,
};

async function render(held: FolieEventEventView, editable = true) {
  const setResale = vi.fn(
    async (_id: string, _payload: SetFolieEventResalePayload): Promise<void> => undefined,
  );
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [provider, { provide: TicketedEventsService, useValue: { setResale } }],
  });
  const fixture = TestBed.createComponent(EventResaleCard);
  fixture.componentRef.setInput('event', held);
  fixture.componentRef.setInput('editable', editable);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root: HTMLElement = fixture.nativeElement;
  return { fixture, card: fixture.componentInstance, root, setResale, changed };
}

describe('EventResaleCard', () => {
  it('fermée, ne montre que le choix de l’ouvrir ; ouverte, ses trois réglages', async () => {
    const { fixture, card, root } = await render(event());
    expect(root.querySelectorAll('fold-select')).toHaveLength(1);
    expect(card.canSave()).toBe(false);
    card.price.set('current');
    await fixture.whenStable();
    expect(root.querySelectorAll('fold-select')).toHaveLength(2);
    expect(root.querySelector('fold-number-input')).not.toBeNull();
  });

  it('enregistre en minutes et en centimes, une fois par version', async () => {
    const held = event();
    const { card, setResale, changed } = await render(held);
    card.price.set('seller');
    card.opens.set('always');
    card.hours.set(1.5);
    card.fee.set('2,50');
    await card.save();
    await card.save();
    expect(setResale).toHaveBeenCalledExactlyOnceWith(held.id, {
      version: held.version,
      price: 'seller',
      opens: 'always',
      closesMinutesBefore: 90,
      feeCents: 250,
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('la fermer envoie un prix nul et garde les autres réglages', async () => {
    const { card, setResale } = await render(event({ resale: OPEN }));
    card.price.set('');
    await card.save();
    expect(setResale).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ price: null, feeCents: 150 }),
    );
  });

  it('moins d’une heure, ou des frais illisibles : rien à enregistrer', async () => {
    const { card } = await render(event({ resale: OPEN }));
    card.hours.set(0.5);
    expect(card.canSave()).toBe(false);
    card.hours.set(3);
    expect(card.canSave()).toBe(true);
    card.fee.set('deux');
    expect(card.canSave()).toBe(false);
  });

  it('en lecture seule, ou annulé : rien ne s’enregistre', async () => {
    const { card, root } = await render(event({ resale: OPEN, status: 'cancelled' }));
    card.price.set('current');
    expect(card.canSave()).toBe(false);
    expect(root.querySelector('[data-save-resale]')).toBeNull();
  });

  it('un refus du serveur se lit sur la carte', async () => {
    const { fixture, card, root, setResale } = await render(event());
    setResale.mockRejectedValueOnce(refusal('Rechargez l’événement.'));
    card.price.set('paid');
    await card.save();
    await fixture.whenStable();
    expect(root.querySelector('[data-resale-refusal]')?.textContent).toContain('Rechargez');
  });
});
