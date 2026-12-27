import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type {
  FolieEventTicketingKeyPurpose,
  FolieEventTicketingKeyRingView,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { ticketingKey, ticketingRing } from '../__tests__/ticketing-key-fixtures';
import { TicketingKeysService } from '../data/ticketing-keys.service';
import { TicketingKeyCard } from './ticketing-key-card';

const NOT_APPLIED = new HttpErrorResponse({
  status: 503,
  error: { message: 'Enregistré, pas encore appliqué : recommencez.' },
});

async function render(ring: FolieEventTicketingKeyRingView = ticketingRing(), canWrite = true) {
  const rotate = vi.fn(async (_purpose: FolieEventTicketingKeyPurpose) => undefined);
  const withdraw = vi.fn(async (_id: string) => undefined);
  const answer: { confirmed: true | undefined } = { confirmed: true };
  const open = vi.fn(() => ({ closed: Promise.resolve(answer.confirmed) }));
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: TicketingKeysService, useValue: { rotate, withdraw } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(TicketingKeyCard);
  fixture.componentRef.setInput('ring', ring);
  fixture.componentRef.setInput('canWrite', canWrite);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const find = (selector: string) => root.querySelector<HTMLButtonElement>(selector);
  const click = async (selector: string) => {
    find(selector)?.click();
    await settle();
    await fixture.whenStable();
  };
  /** Le bouton que la confirmation révèle, sous le même mot. */
  const confirm = async () => {
    [...root.querySelectorAll('button')]
      .find(
        (button) =>
          button.textContent?.trim() === 'Changer la clé' && !button.matches('[data-rotate]'),
      )
      ?.click();
    await settle();
    await fixture.whenStable();
  };
  return { fixture, root, find, click, confirm, rotate, withdraw, open, answer, notify, changed };
}

describe('TicketingKeyCard', () => {
  it('montre l’état, l’auteur et huit caractères du numéro, sans geste pour qui ne fait que lire', async () => {
    const { root, find } = await render(ticketingRing(), false);
    expect(root.textContent).toContain('Le QR des billets');
    expect(root.textContent).toContain('Sert en ce moment');
    expect(root.textContent).toContain('par le serveur');
    expect(root.textContent).toContain('01JGABCD');
    expect(root.textContent).not.toContain('01JGABCDE');
    expect(find('[data-rotate]')).toBeNull();
    expect(find('[data-withdraw]')).toBeNull();
  });

  it('changer la clé demande une confirmation, qui dit les 48 heures', async () => {
    const { root, click, confirm, rotate, notify, changed } = await render();
    await click('[data-rotate]');
    expect(root.textContent).toContain('Rien ne casse');
    expect(root.textContent).toContain('48 heures');
    expect(rotate).not.toHaveBeenCalled();
    await confirm();
    expect(rotate).toHaveBeenCalledExactlyOnceWith('ticket_qr');
    expect(notify.success).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalledOnce();
  });

  it('une clé qui attend déjà empêche d’en changer, et dit pourquoi', async () => {
    const { find, click, rotate } = await render(
      ticketingRing({ keys: [ticketingKey({ id: 'NEW', state: 'waiting' }), ticketingKey()] }),
    );
    expect(find('[data-rotate]')?.disabled).toBe(true);
    const reason = find('[data-blocked]');
    expect(reason?.textContent).toContain('attend déjà');
    expect(find('[data-rotate]')?.getAttribute('aria-describedby')).toBe(reason?.id);
    await click('[data-rotate]');
    expect(rotate).not.toHaveBeenCalled();
  });

  it('retirer passe par le panneau ; le fermer ne retire rien', async () => {
    const { click, open, answer, withdraw } = await render();
    answer.confirmed = undefined;
    await click('[data-withdraw]');
    expect(open).toHaveBeenCalledOnce();
    expect(withdraw).not.toHaveBeenCalled();
    answer.confirmed = true;
    await click('[data-withdraw]');
    expect(withdraw).toHaveBeenCalledExactlyOnceWith('01JGABCDEFGHJKMNPQRSTVWXYZ');
  });

  it('un retrait pas encore appliqué se recommence, même la clé déjà marquée retirée', async () => {
    const { fixture, find, click, withdraw, notify } = await render();
    withdraw.mockRejectedValueOnce(NOT_APPLIED);
    await click('[data-withdraw]');
    expect(find('[data-refusal]')?.textContent).toContain('pas encore appliqué');
    fixture.componentRef.setInput(
      'ring',
      ticketingRing({
        keys: [
          ticketingKey({
            state: 'withdrawn',
            withdrawn: { at: '2030-01-04T09:00:00.000Z', name: 'Marie Blanc' },
          }),
        ],
      }),
    );
    await fixture.whenStable();
    expect(find('[data-withdraw]')).toBeNull();
    await click('[data-again]');
    expect(withdraw).toHaveBeenCalledTimes(2);
    expect(find('[data-refusal]')).toBeNull();
    expect(notify.success).toHaveBeenCalledOnce();
  });

  it('un refus net se dit, sans proposer de recommencer', async () => {
    const { find, click, confirm, rotate, changed } = await render();
    rotate.mockRejectedValueOnce(refusal('Une clé attend déjà son heure.'));
    await click('[data-rotate]');
    await confirm();
    expect(find('[data-refusal]')?.textContent).toContain('attend déjà son heure');
    expect(find('[data-again]')).toBeNull();
    expect(changed).toHaveBeenCalledOnce();
  });

  it('plus rien ne signe : l’alerte dit quoi vérifier d’abord, et crée une clé neuve', async () => {
    const stopped = ticketingRing({
      purpose: 'access_link',
      canSign: false,
      keys: [ticketingKey({ state: 'unreadable' })],
    });
    const { find, click, rotate } = await render(stopped);
    expect(find('[data-stopped]')?.textContent).toContain('sont arrêtées');
    expect(find('[data-stopped]')?.textContent).toContain('clé de chiffrement du serveur');
    expect(find('[data-rotate]')).toBeNull();
    await click('[data-create]');
    expect(rotate).toHaveBeenCalledExactlyOnceWith('access_link');
  });
});
