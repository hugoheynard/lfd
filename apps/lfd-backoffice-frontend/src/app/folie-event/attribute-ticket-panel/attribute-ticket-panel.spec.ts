import { TestBed } from '@angular/core/testing';
import type {
  AttributeFolieEventTicketPayload,
  FolieEventTicketAttendee,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { guestTicket, notifyDouble, refusal } from '../__tests__/fixtures';
import { TicketingService } from '../data/ticketing.service';
import { AttributeTicketPanel } from './attribute-ticket-panel';

async function render(attendee: FolieEventTicketAttendee | null = null) {
  const attributeTicket = vi.fn(
    async (_id: string, _payload: AttributeFolieEventTicketPayload) => undefined,
  );
  const close = vi.fn();
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: TicketingService, useValue: { attributeTicket } },
    ],
  });
  const fixture = TestBed.createComponent(AttributeTicketPanel);
  fixture.componentRef.setInput('data', {
    holder: 'Ada Lovelace',
    ticket: guestTicket({ attendee }),
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, attributeTicket, close };
}

describe('AttributeTicketPanel', () => {
  it('sans nom, rien ne part ; rien à retirer non plus', async () => {
    const { panel, root, attributeTicket } = await render();
    panel.name.set('  ');
    await panel.submit();
    expect(attributeTicket).not.toHaveBeenCalled();
    expect(root.querySelector('[data-remove]')).toBeNull();
  });

  it('envoie le nom rogné ; une adresse vide part « inconnue », et le panneau ferme sur true', async () => {
    const { panel, attributeTicket, close } = await render();
    panel.name.set(' Marie Curie ');
    panel.email.set(' ');
    await panel.submit();
    expect(attributeTicket).toHaveBeenCalledExactlyOnceWith('tk_1', {
      attendee: { name: 'Marie Curie', email: null },
    });
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('un billet déjà attribué montre son nom, et se retire', async () => {
    const { panel, root, attributeTicket } = await render({ name: 'Marie', email: 'm@test.fr' });
    expect(panel.name()).toBe('Marie');
    expect(panel.email()).toBe('m@test.fr');
    root.querySelector<HTMLButtonElement>('[data-remove]')?.click();
    expect(attributeTicket).toHaveBeenCalledExactlyOnceWith('tk_1', { attendee: null });
  });

  it('garde le refus de l’API dans le panneau', async () => {
    const { fixture, panel, root, attributeTicket, close } = await render();
    attributeTicket.mockRejectedValueOnce(refusal('Ce billet est déjà entré.'));
    panel.name.set('Marie');
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('déjà entré');
    expect(close).not.toHaveBeenCalled();
  });
});
