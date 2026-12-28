import { TestBed } from '@angular/core/testing';
import type { FolieEventRefundPreviewView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { plain, refundPreview, refundTicket } from '../__tests__/refund-fixtures';
import { RefundsService } from '../data/refunds.service';
import { RefundPurchasePanel } from './refund-purchase-panel';

async function render(held: FolieEventRefundPreviewView = refundPreview(), failing = false) {
  const read = vi.fn(async (_id: string) => held);
  if (failing) {
    read.mockRejectedValueOnce(refusal('Panne.'));
  }
  const refundTotal = vi.fn(
    async (_id: string, tickets: readonly string[]) => 1500 * tickets.length,
  );
  const refund = vi.fn(async (_id: string, _tickets: readonly string[], _key: string) => undefined);
  const close = vi.fn();
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: RefundsService, useValue: { refundPreview: read, refundTotal, refund } },
    ],
  });
  const fixture = TestBed.createComponent(RefundPurchasePanel);
  fixture.componentRef.setInput('data', { purchaseId: 'pu_1', buyerName: 'Ada Lovelace' });
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  const box = (id: string) =>
    root.querySelector<HTMLInputElement>(`[data-ticket="${id}"] input[type="checkbox"]`);
  const button = () => root.querySelector<HTMLButtonElement>('[data-submit]');
  return {
    panel: fixture.componentInstance,
    root,
    redraw,
    box,
    button,
    read,
    refund,
    refundTotal,
    close,
    notify,
  };
}

describe('RefundPurchasePanel', () => {
  it('ne coche aucun billet d’office, et n’envoie rien sans choix', async () => {
    const { panel, box, button, refund } = await render();
    expect(box('tk_1')?.checked).toBe(false);
    expect(box('tk_2')?.checked).toBe(false);
    expect(button()?.disabled).toBe(true);
    await panel.submit();
    expect(refund).not.toHaveBeenCalled();
  });

  it('cocher met le total sur le bouton ; l’envoi porte les billets triés et ferme sur true', async () => {
    const { panel, box, button, redraw, refund, close, notify } = await render();
    box('tk_2')?.click();
    box('tk_1')?.click();
    await redraw();
    expect(plain(button())).toBe('Rembourser 30,00 €');
    await panel.submit();
    expect(refund).toHaveBeenCalledExactlyOnceWith('pu_1', ['tk_1', 'tk_2'], expect.any(String));
    expect(notify.success).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('un billet qui ne se rend pas reste visible, non cochable, avec sa raison', async () => {
    const { panel, root, box, redraw, button } = await render(
      refundPreview({
        tickets: [
          refundTicket('tk_1', { state: 'used', block: 'used' }),
          refundTicket('tk_2', { pendingWish: true }),
        ],
      }),
    );
    expect(box('tk_1')?.disabled).toBe(true);
    expect(plain(root.querySelector('[data-ticket="tk_1"]'))).toContain('Entré à la porte');
    expect(plain(root.querySelector('[data-ticket="tk_2"]'))).toContain('L’acheteur a demandé');
    panel.toggle('tk_1', true);
    await redraw();
    expect(panel.amountCents()).toBeNull();
    expect(button()?.disabled).toBe(true);
  });

  it('payée sans place : tout l’encaissé, sans choix ni billet envoyé', async () => {
    const { panel, root, button, refund } = await render(
      refundPreview({ state: 'paid_unfulfilled', rendersRemainder: true, tickets: [] }),
    );
    expect(root.querySelector('fold-checkbox')).toBeNull();
    expect(plain(button())).toBe('Rembourser 30,00 €');
    await panel.submit();
    expect(refund).toHaveBeenCalledExactlyOnceWith('pu_1', [], expect.any(String));
  });

  it('une commande qui ne se rembourse plus le dit, sans bouton', async () => {
    const closed = await render(refundPreview({ state: 'refunded', refundable: false }));
    expect(plain(closed.root.querySelector('[data-nothing]'))).toContain('déjà remboursée');
    expect(closed.button()).toBeNull();
    TestBed.resetTestingModule();
    const spent = await render(
      refundPreview({ tickets: [refundTicket('tk_1', { block: 'refunded' })] }),
    );
    expect(plain(spent.root.querySelector('[data-nothing]'))).toContain('Aucun billet');
    expect(spent.button()).toBeNull();
  });

  it('garde le refus dans le panneau ; la même sélection rejoue sa clé, une autre en prend une neuve', async () => {
    const { panel, root, redraw, refund, close } = await render();
    refund.mockRejectedValue(refusal('Un billet vient de changer.'));
    panel.toggle('tk_1', true);
    await redraw();
    await panel.submit();
    await redraw();
    expect(plain(root.querySelector('[data-refusal]'))).toContain('Un billet vient de changer.');
    expect(close).not.toHaveBeenCalled();
    await panel.submit();
    panel.toggle('tk_2', true);
    await redraw();
    await panel.submit();
    const keys = refund.mock.calls.map(([, , key]) => key);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('sans total lu au serveur, rien ne part ; il se recalcule', async () => {
    const { panel, root, redraw, refund, refundTotal, button } = await render();
    refundTotal.mockRejectedValueOnce(refusal('Panne.'));
    panel.toggle('tk_1', true);
    await redraw();
    expect(button()?.disabled).toBe(true);
    await panel.submit();
    expect(refund).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('[data-total-failed] button')?.click();
    await redraw();
    expect(plain(button())).toBe('Rembourser 15,00 €');
  });

  it('un double clic ne part qu’une fois', async () => {
    const { panel, redraw, refund } = await render();
    panel.toggle('tk_1', true);
    await redraw();
    await Promise.all([panel.submit(), panel.submit()]);
    expect(refund).toHaveBeenCalledOnce();
  });

  it('un aperçu illisible se réessaie', async () => {
    const { root, redraw, button } = await render(refundPreview(), true);
    expect(plain(root.querySelector('fold-empty-state'))).toContain('Panne.');
    expect(button()).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(root.querySelectorAll('[data-ticket]')).toHaveLength(2);
  });
});
