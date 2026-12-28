import { TestBed } from '@angular/core/testing';
import type {
  FolieEventEventView,
  SetFolieEventPartnerLogosPayload,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventPartnersCard, MAX_PARTNERS } from './event-partners-card';

const RICARD = { name: 'Ricard', logoUrl: 'https://cdn.test/r.png', website: null };
const EVIAN = { name: 'Evian', logoUrl: null, website: 'https://evian.fr/' };

async function render(view: FolieEventEventView, editable = true) {
  const setPartnerLogos = vi.fn(
    async (_id: string, _payload: SetFolieEventPartnerLogosPayload): Promise<void> => undefined,
  );
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      { provide: TicketedEventsService, useValue: { setPartnerLogos } },
    ],
  });
  const fixture = TestBed.createComponent(EventPartnersCard);
  fixture.componentRef.setInput('event', view);
  fixture.componentRef.setInput('editable', editable);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, setPartnerLogos };
}

describe('EventPartnersCard', () => {
  it('ajoute, monte et enregistre la liste entière, sur la version vue', async () => {
    const { card, setPartnerLogos } = await render(event({ partnerLogos: [RICARD] }));
    expect(card.canSave()).toBe(false);
    card.add();
    expect(card.canSave()).toBe(false);
    card.set(1, { name: ' Evian ', website: ' https://evian.fr/ ' });
    card.moveUp(1);
    await card.save();
    expect(setPartnerLogos).toHaveBeenCalledExactlyOnceWith('ev_1', {
      version: 7,
      partnerLogos: [EVIAN, RICARD],
    });
    // Tant que l'événement n'est pas relu, la version est périmée.
    expect(card.canSave()).toBe(false);
  });

  it('n’en ajoute pas au-delà du maximum', async () => {
    const full = Array.from({ length: MAX_PARTNERS }, (_, i) => ({ ...EVIAN, name: `P${i}` }));
    const { root } = await render(event({ partnerLogos: full }));
    expect(root.querySelectorAll('[data-partner]')).toHaveLength(MAX_PARTNERS);
    expect(root.querySelector('[data-add]')).toBeNull();
  });

  it('un refus se lit, et la saisie reste', async () => {
    const { fixture, card, root, setPartnerLogos } = await render(event());
    setPartnerLogos.mockRejectedValueOnce(refusal('Pas en https.'));
    card.add();
    card.set(0, { name: 'Evian', website: 'evian.fr' });
    await card.save();
    await settle();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Pas en https.');
    expect(card.rows()).toHaveLength(1);
  });

  it('en lecture seule, montre sans rien proposer', async () => {
    const { root } = await render(event({ partnerLogos: [RICARD] }), false);
    expect(root.querySelector('[data-partner]')).not.toBeNull();
    for (const action of ['[data-add]', '[data-remove]', '[data-save]']) {
      expect(root.querySelector(action)).toBeNull();
    }
  });
});
