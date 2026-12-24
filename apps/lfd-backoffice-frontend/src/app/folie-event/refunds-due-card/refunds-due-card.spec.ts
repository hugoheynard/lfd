import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { FolieEventRefundDueView } from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent, FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { plain, refundDue } from '../__tests__/refund-fixtures';
import { RefundsService } from '../data/refunds.service';
import { RefundPurchasePanel } from '../refund-purchase-panel/refund-purchase-panel';
import { RefundsDueCard } from './refunds-due-card';

interface Scene {
  readonly held?: readonly FolieEventRefundDueView[];
  readonly canRead?: boolean;
  readonly canRefund?: boolean;
  readonly canMark?: boolean;
  readonly closedWith?: true;
}

async function render(scene: Scene = {}) {
  const { held = [refundDue()], canRead = true, canRefund = true, canMark = true } = scene;
  const due = vi.fn(async (_id: string) => held);
  const refundedByHand = vi.fn(async (_id: string) => undefined);
  const retryResale = vi.fn(async (_id: string) => undefined);
  const open = vi.fn(() => ({ closed: Promise.resolve(scene.closedWith) }));
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: RefundsService, useValue: { due, refundedByHand, retryResale } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(RefundsDueCard);
  fixture.componentRef.setInput('eventId', 'ev_1');
  fixture.componentRef.setInput('canRead', canRead);
  fixture.componentRef.setInput('canRefund', canRefund);
  fixture.componentRef.setInput('canMark', canMark);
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
  return { fixture, card, root, redraw, due, refundedByHand, retryResale, open, changed };
}

describe('RefundsDueCard', () => {
  it('sans le droit des inscrits, le nomme et ne lit rien', async () => {
    const { root, due } = await render({ canRead: false });
    expect(plain(root.querySelector('[data-missing-right]'))).toContain('Folie Events — Inscrits');
    expect(due).not.toHaveBeenCalled();
  });

  it('dit qui, combien et pourquoi', async () => {
    const { root } = await render({
      held: [refundDue(), refundDue({ purchaseId: 'pu_2', reason: 'unfulfilled' })],
    });
    const [cancelled, unfulfilled] = [...root.querySelectorAll('[data-due]')];
    expect(plain(cancelled)).toContain('ada@test.fr · Payé 30,00 € le');
    expect(plain(cancelled)).toContain('2 billets payés annulés');
    expect(plain(unfulfilled)).toContain('Payée sans place');
  });

  it('un vendeur se relance, du montant de la revente, sans panneau', async () => {
    const { root, redraw, retryResale, open, changed } = await render({
      held: [
        refundDue({
          reason: 'resold',
          resaleListingId: 'rl_1',
          cancelledTickets: 1,
          dueCents: 1300,
        }),
        refundDue({
          reason: 'resold',
          resaleListingId: 'rl_2',
          cancelledTickets: 1,
          dueCents: 900,
        }),
      ],
    });
    const rows = [...root.querySelectorAll('[data-due]')];
    expect(rows).toHaveLength(2);
    expect(plain(rows[0])).toContain('13,00 € à rendre');
    expect(plain(rows[0])).toContain('Billet revendu à un autre client');
    expect(root.querySelector('[data-refund]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-retry-resale]')?.click();
    await redraw();
    expect(retryResale).toHaveBeenCalledExactlyOnceWith('rl_1');
    expect(open).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalledOnce();
  });

  it('rembourser ouvre le panneau, et prévient la page', async () => {
    const { card, open, changed } = await render({ closedWith: true });
    await card.refund(refundDue());
    expect(open).toHaveBeenCalledExactlyOnceWith(RefundPurchasePanel, {
      data: { purchaseId: 'pu_1', buyerName: 'Ada Lovelace' },
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('« Déjà remboursé à la main » ne part qu’une fois confirmé, l’avertissement sous les yeux', async () => {
    const { fixture, root, redraw, refundedByHand, changed } = await render();
    root.querySelector<HTMLButtonElement>('[data-by-hand]')?.click();
    await redraw();
    expect(refundedByHand).not.toHaveBeenCalled();
    expect(plain(root)).toContain('Seulement si vous avez déjà rendu l’argent chez le prestataire');
    fixture.debugElement
      .query(By.directive(FoldInlineConfirmComponent))
      .triggerEventHandler('confirmed', '');
    await redraw();
    expect(refundedByHand).toHaveBeenCalledExactlyOnceWith('pu_1');
    expect(changed).toHaveBeenCalledOnce();
  });

  it('garde un refus à l’écran', async () => {
    const { card, root, redraw, refundedByHand, changed } = await render();
    refundedByHand.mockRejectedValueOnce(refusal('Rien n’est à rendre.'));
    await card.markByHand(refundDue());
    await redraw();
    expect(plain(root.querySelector('[data-refusal]'))).toContain('Rien n’est à rendre.');
    expect(changed).not.toHaveBeenCalled();
  });

  it('chaque geste suit son propre droit', async () => {
    const marker = await render({ canRefund: false });
    expect(marker.root.querySelector('[data-refund]')).toBeNull();
    expect(marker.root.querySelector('[data-by-hand]')).not.toBeNull();
    TestBed.resetTestingModule();
    const refunder = await render({ canMark: false });
    expect(refunder.root.querySelector('[data-refund]')).not.toBeNull();
    expect(refunder.root.querySelector('[data-by-hand]')).toBeNull();
  });

  it('se relit après un geste ailleurs ; un échec se dit et se réessaie', async () => {
    const { fixture, root, redraw, due } = await render({ held: [] });
    expect(plain(root.querySelector('fold-empty-state'))).toContain('Rien à rembourser');
    due.mockRejectedValueOnce(refusal('Panne.'));
    fixture.componentRef.setInput('revision', 1);
    await redraw();
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(due).toHaveBeenCalledTimes(3);
  });
});
