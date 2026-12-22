import { TestBed } from '@angular/core/testing';
import type { FolieEventGuestView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { guest, guestTicket, notifyDouble, refusal } from '../__tests__/fixtures';
import { TicketingService } from '../data/ticketing.service';
import { ResendTickets } from './resend-tickets';

async function render(held: FolieEventGuestView) {
  const resendTickets = vi.fn(
    async (_kind: string, _id: string, _key: string): Promise<void> => undefined,
  );
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [provider, { provide: TicketingService, useValue: { resendTickets } }],
  });
  const fixture = TestBed.createComponent(ResendTickets);
  fixture.componentRef.setInput('guest', held);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, resendTickets, notify };
}

describe('ResendTickets', () => {
  it('dit combien de billets partent, et à quelle adresse, avant d’envoyer', async () => {
    const tickets = [guestTicket(), guestTicket({ state: 'used' }), guestTicket()];
    const { fixture, root, resendTickets } = await render(guest({ tickets }));
    root.querySelector<HTMLElement>('[data-resend]')?.click();
    await fixture.whenStable();
    expect(root.textContent).toContain('Renvoyer 2 billets à ada@test.fr ?');
    expect(resendTickets).not.toHaveBeenCalled();
  });

  it.each(['registration', 'purchase'] as const)('%s : part sous sa clé', async (kind) => {
    const { card, resendTickets, notify } = await render(guest({ kind, id: 'x_1' }));
    await card.resend();
    expect(resendTickets).toHaveBeenCalledExactlyOnceWith(kind, 'x_1', expect.any(String));
    expect(notify.success).toHaveBeenCalledOnce();
  });

  it('un réessai garde la clé, un nouvel envoi en prend une autre', async () => {
    const { fixture, card, root, resendTickets, notify } = await render(guest());
    resendTickets.mockRejectedValueOnce(refusal('Aucun billet valide à renvoyer.'));
    await card.resend();
    await fixture.whenStable();
    expect(root.querySelector('[data-resend-refusal]')?.textContent).toContain('Aucun billet');
    expect(notify.success).not.toHaveBeenCalled();
    await card.resend();
    await card.resend();
    const [first, retry, again] = resendTickets.mock.calls.map(([, , key]) => key);
    expect(retry).toBe(first);
    expect(again).not.toBe(first);
  });

  it('rien à renvoyer sans billet valide, ni pour un billet offert', async () => {
    const used = await render(guest({ tickets: [guestTicket({ state: 'used' })] }));
    expect(used.root.querySelector('[data-resend]')).toBeNull();
    TestBed.resetTestingModule();
    const offered = await render(guest({ kind: 'offer' }));
    expect(offered.root.querySelector('[data-resend]')).toBeNull();
  });
});
