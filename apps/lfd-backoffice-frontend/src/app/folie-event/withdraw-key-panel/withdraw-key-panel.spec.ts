import { TestBed } from '@angular/core/testing';
import type { FolieEventTicketingKeyPurpose } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { WithdrawKeyPanel } from './withdraw-key-panel';

async function render(purpose: FolieEventTicketingKeyPurpose = 'ticket_qr') {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [{ provide: FoldPanelRef, useValue: { close } }],
  });
  const fixture = TestBed.createComponent(WithdrawKeyPanel);
  fixture.componentRef.setInput('data', { purpose, number: '01JGABCD' });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, close };
}

describe('WithdrawKeyPanel', () => {
  it('dit ce qui arrive aux billets, aux e-mails en route et aux téléphones sans réseau', async () => {
    const { root } = await render();
    const said = root.querySelector('[data-consequences]')?.textContent;
    expect(said).toContain('refusés à l’entrée');
    expect(said).toContain('dernières 24 heures');
    expect(said).toContain('sans réseau');
    expect(said).toContain('mise à jour du serveur');
  });

  it('pour les liens, nomme les trois sortes qui cessent de marcher', async () => {
    const { root } = await render('access_link');
    const said = root.querySelector('[data-consequences]')?.textContent;
    expect(said).toContain('« mes billets »');
    expect(said).toContain('invitations');
    expect(said).toContain('liens de table');
  });

  it('ne se valide qu’avec le mot recopié', async () => {
    const { fixture, panel, root, close } = await render();
    const submit = () => root.querySelector<HTMLButtonElement>('[data-submit]');
    expect(submit()?.disabled).toBe(true);
    panel.typed.set('retirer');
    panel.submit();
    expect(close).not.toHaveBeenCalled();
    panel.typed.set(' RETIRER ');
    await fixture.whenStable();
    expect(submit()?.disabled).toBe(false);
    panel.submit();
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });
});
