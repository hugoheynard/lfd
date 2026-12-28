import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { FolieEventRefundWishView } from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { plain, refundWish } from '../__tests__/refund-fixtures';
import { MAX_WISHES_PER_LOT, RefundsService } from '../data/refunds.service';
import { RefundWishesCard } from './refund-wishes-card';

const TWO = [refundWish('w_2'), refundWish('w_1', { willLapse: 'ticket_used' })];

async function render(held: readonly FolieEventRefundWishView[], canWrite = true) {
  const wishes = vi.fn(async (_id: string) => held);
  const wishesTotal = vi.fn(async (_id: string, _ids: readonly string[]) => 1500);
  const validateWishes = vi.fn(async (_ids: readonly string[], _key: string) => undefined);
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: RefundsService, useValue: { wishes, wishesTotal, validateWishes } },
    ],
  });
  const fixture = TestBed.createComponent(RefundWishesCard);
  fixture.componentRef.setInput('eventId', 'ev_1');
  fixture.componentRef.setInput('canWrite', canWrite);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  const card = fixture.componentInstance;
  return { fixture, card, root, redraw, wishes, validateWishes, changed, notify };
}

describe('RefundWishesCard', () => {
  it('une demande qui tomberait le dit, et ne compte pas dans l’argent rendu', async () => {
    const { card, root, redraw } = await render(TWO);
    expect(plain(root.querySelectorAll('[data-wish]')[1])).toContain(
      'elle tombera sans argent rendu : le billet est entré à la porte',
    );
    root.querySelector<HTMLInputElement>('[data-all] input')?.click();
    await redraw();
    expect(card.chosen()).toHaveLength(2);
    expect(card.amountCents()).toBe(1500);
    expect(plain(root.querySelector('[data-total]'))).toBe(
      '2 demandes, dont 1 sans argent rendu : 15,00 € à rendre.',
    );
  });

  it('valide le lot trié une fois confirmé, puis vide la sélection et prévient la page', async () => {
    const { fixture, card, root, redraw, validateWishes, changed } = await render(TWO);
    card.toggleAll(true);
    await redraw();
    root.querySelector<HTMLButtonElement>('[data-validate]')?.click();
    await redraw();
    expect(validateWishes).not.toHaveBeenCalled();
    expect(root.textContent).toContain('C’est définitif');
    fixture.debugElement
      .query(By.directive(FoldInlineConfirmComponent))
      .triggerEventHandler('confirmed', '');
    await redraw();
    expect(validateWishes).toHaveBeenCalledExactlyOnceWith(['w_1', 'w_2'], expect.any(String));
    expect(card.chosen()).toHaveLength(0);
    expect(changed).toHaveBeenCalledOnce();
  });

  it('sans rien de coché, rien ne part', async () => {
    const { card, root, validateWishes } = await render(TWO);
    expect(root.querySelector<HTMLButtonElement>('[data-validate]')?.disabled).toBe(true);
    await card.validate();
    expect(validateWishes).not.toHaveBeenCalled();
  });

  it('au-delà d’un lot, coche les premières seulement, et refuse d’en envoyer plus', async () => {
    const many = Array.from({ length: MAX_WISHES_PER_LOT + 1 }, (_, rank) =>
      refundWish(`w_${rank}`),
    );
    const { card, root, redraw, validateWishes } = await render(many);
    expect(plain(root.querySelector('[data-limit]'))).toContain('100 demandes au plus');
    card.toggleAll(true);
    await redraw();
    expect(card.chosen()).toHaveLength(MAX_WISHES_PER_LOT);
    expect(card.canSubmit()).toBe(true);
    card.toggle(`w_${MAX_WISHES_PER_LOT}`, true);
    await redraw();
    expect(card.canSubmit()).toBe(false);
    await card.validate();
    expect(validateWishes).not.toHaveBeenCalled();
  });

  it('un refus reste à l’écran avec la sélection, et le réessai garde la clé', async () => {
    const { card, root, redraw, validateWishes, changed } = await render(TWO);
    validateWishes.mockRejectedValueOnce(refusal('Le prestataire refuse.'));
    card.toggleAll(true);
    await redraw();
    await card.validate();
    await redraw();
    expect(plain(root.querySelector('[data-refusal]'))).toContain('Le prestataire refuse.');
    expect(card.chosen()).toHaveLength(2);
    expect(changed).not.toHaveBeenCalled();
    await card.validate();
    expect(validateWishes.mock.calls[1]?.[1]).toBe(validateWishes.mock.calls[0]?.[1]);
  });

  it('en lecture seule, la liste se lit sans case ni bouton', async () => {
    const { root } = await render(TWO, false);
    expect(root.querySelectorAll('[data-wish]')).toHaveLength(2);
    expect(root.querySelector('fold-checkbox')).toBeNull();
    expect(root.querySelector('[data-validate]')).toBeNull();
  });

  it('se relit après un geste ailleurs ; un échec se dit et se réessaie', async () => {
    const { fixture, root, redraw, wishes } = await render([]);
    expect(plain(root.querySelector('fold-empty-state'))).toContain('Aucune demande en attente');
    wishes.mockRejectedValueOnce(refusal('Panne.'));
    fixture.componentRef.setInput('revision', 1);
    await redraw();
    expect(plain(root.querySelector('fold-empty-state'))).toContain('n’ont pas pu être lues');
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(wishes).toHaveBeenCalledTimes(3);
  });
});
