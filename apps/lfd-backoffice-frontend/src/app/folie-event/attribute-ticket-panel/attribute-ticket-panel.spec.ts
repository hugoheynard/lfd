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

  it('un nom changé demande si c’est la même personne, sans rien présumer', async () => {
    const { fixture, panel, root, attributeTicket } = await render({ name: 'Mari', email: null });
    expect(panel.identity()).toBe('same');
    panel.name.set('Marie');
    expect(panel.identity()).toBeNull();
    await fixture.whenStable();
    expect(root.querySelector('[data-identity]')).not.toBeNull();
    await panel.submit();
    expect(attributeTicket).not.toHaveBeenCalled();
    panel.identity.set('same');
    await panel.submit();
    panel.identity.set('other');
    await panel.submit();
    const attendee = { name: 'Marie', email: null };
    expect(attributeTicket.mock.calls).toEqual([
      ['tk_1', { attendee, samePerson: true }],
      ['tk_1', { attendee, samePerson: false }],
    ]);
  });

  it('une autre personne du même nom, sans adresse, se dit sans rien retaper', async () => {
    const { panel, attributeTicket } = await render({ name: 'Marie', email: null });
    panel.identity.set('other');
    await panel.submit();
    expect(attributeTicket).toHaveBeenCalledExactlyOnceWith('tk_1', {
      attendee: { name: 'Marie', email: null },
      samePerson: false,
    });
  });

  it('une adresse seule changée demande aussi : deux Marie sont deux personnes', async () => {
    const { panel, attributeTicket } = await render({ name: 'Marie', email: 'm@test.fr' });
    panel.email.set('marie@test.fr');
    expect(panel.canSubmit()).toBe(false);
    panel.identity.set('same');
    await panel.submit();
    expect(attributeTicket).toHaveBeenCalledExactlyOnceWith('tk_1', {
      attendee: { name: 'Marie', email: 'marie@test.fr' },
      samePerson: true,
    });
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
