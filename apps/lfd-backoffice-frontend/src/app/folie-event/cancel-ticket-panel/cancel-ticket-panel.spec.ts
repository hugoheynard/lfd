import { TestBed } from '@angular/core/testing';
import type { CancelFolieEventTicketPayload } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { guestTicket, notifyDouble, refusal } from '../__tests__/fixtures';
import { TicketingService } from '../data/ticketing.service';
import { CancelTicketPanel } from './cancel-ticket-panel';

async function render(paid = false) {
  const cancelTicket = vi.fn(
    async (_id: string, _payload: CancelFolieEventTicketPayload) => undefined,
  );
  const close = vi.fn();
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: TicketingService, useValue: { cancelTicket } },
    ],
  });
  const fixture = TestBed.createComponent(CancelTicketPanel);
  fixture.componentRef.setInput('data', {
    holder: 'Ada Lovelace',
    ticket: guestTicket(),
    paid,
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, cancelTicket, close, notify };
}

describe('CancelTicketPanel', () => {
  it('ne s’envoie pas sans motif', async () => {
    const { panel, cancelTicket } = await render();
    panel.reason.set('  ');
    expect(panel.canSubmit()).toBe(false);
    await panel.submit();
    expect(cancelTicket).not.toHaveBeenCalled();
  });

  it('avertit que l’argent est gardé, pour un billet payé seulement', async () => {
    const free = await render();
    expect(free.root.querySelector('[data-money-kept]')).toBeNull();
    TestBed.resetTestingModule();
    const paid = await render(true);
    expect(paid.root.querySelector('[data-money-kept]')?.textContent).toContain('Rembourser');
  });

  it('envoie le motif rogné, et ferme sur true', async () => {
    const { panel, cancelTicket, close, notify } = await render();
    panel.reason.set(' Doublon ');
    await panel.submit();
    expect(cancelTicket).toHaveBeenCalledExactlyOnceWith('tk_1', { reason: 'Doublon' });
    expect(notify.success).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('garde le refus de l’API dans le panneau', async () => {
    const { fixture, panel, root, cancelTicket, close } = await render();
    cancelTicket.mockRejectedValueOnce(refusal('Ce billet est déjà annulé.'));
    panel.reason.set('Doublon');
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('déjà annulé');
    expect(close).not.toHaveBeenCalled();
  });
});
