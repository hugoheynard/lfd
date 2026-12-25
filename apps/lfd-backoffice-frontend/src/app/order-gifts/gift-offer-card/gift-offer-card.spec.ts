import { TestBed } from '@angular/core/testing';
import type { GiftOfferView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { giftOffer } from '../gift-offer.testing';
import { GiftOfferCard } from './gift-offer-card';

function render(offer: GiftOfferView, canWrite = true, refusal: string | null = null) {
  const fixture = TestBed.createComponent(GiftOfferCard);
  fixture.componentRef.setInput('offer', offer);
  fixture.componentRef.setInput('operation', 'Noël 2026');
  fixture.componentRef.setInput('canWrite', canWrite);
  fixture.componentRef.setInput('refusal', refusal);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const buttons = [...root.querySelectorAll('button')];
  const button = (label: string) => buttons.find((one) => one.textContent?.trim() === label);
  return { card: fixture.componentInstance, root, buttons, button };
}

describe('GiftOfferCard', () => {
  it('dit l’article, l’état, la règle, l’opération et les comptes', () => {
    const { root } = render(giftOffer());
    for (const text of [
      'Cidre brut offert',
      'Ouverte',
      'Une par article acheté',
      'Particuliers',
      'Noël 2026',
      '137 commandes sur 500',
      'dont 120 payées',
      '312 cadeaux donnés, sans maximum',
      'sans fin',
    ]) {
      expect(root.textContent).toContain(text);
    }
  });

  it('un article sorti du catalogue garde sa référence', () => {
    const { root } = render(giftOffer({ itemName: null }));
    expect(root.textContent).toContain('Article absent du catalogue');
    expect(root.textContent).toContain('CIDRE-02');
  });

  it('propose la pause, ou la reprise quand elle est en pause', () => {
    const open = render(giftOffer());
    let paused = 0;
    open.card.paused.subscribe(() => (paused += 1));
    open.button('Mettre en pause')?.click();
    expect(paused).toBe(1);
    const held = render(giftOffer({ state: 'paused', pausedAt: '2026-12-27T10:00:00.000Z' }));
    let resumed = 0;
    held.card.resumed.subscribe(() => (resumed += 1));
    held.button('Reprendre')?.click();
    expect(resumed).toBe(1);
    expect(held.button('Mettre en pause')).toBeUndefined();
  });

  it('aucun bouton sans droit d’écriture, ni sur une archivée', () => {
    expect(render(giftOffer(), false).buttons).toHaveLength(0);
    const archived = giftOffer({ state: 'archived', archivedAt: '2027-01-10T10:00:00.000Z' });
    expect(render(archived).buttons).toHaveLength(0);
  });

  it('montre le refus tel quel', () => {
    expect(render(giftOffer(), true, 'Déjà suspendue.').root.textContent).toContain(
      'Déjà suspendue.',
    );
  });
});
