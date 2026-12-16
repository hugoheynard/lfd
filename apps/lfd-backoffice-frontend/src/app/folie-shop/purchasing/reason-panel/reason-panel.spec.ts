import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { httpRefusal } from '../../stock/transfers/__tests__/http-refusal';
import { ReasonPanel } from './reason-panel';

async function render() {
  const send = vi.fn(async (_reason: string): Promise<void> => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [{ provide: FoldPanelRef, useValue: { close } }],
  });
  const fixture = TestBed.createComponent(ReasonPanel);
  fixture.componentRef.setInput('data', {
    title: 'Annuler',
    subtitle: 'F-1',
    explanation: 'Le stock reprend l’opposé.',
    label: 'Pourquoi',
    action: 'Annuler la facture',
    fallback: 'Échec.',
    send,
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, send, close };
}

describe('ReasonPanel', () => {
  it('demande un motif, et un double clic ne l’envoie qu’une fois', async () => {
    const { panel, root, send, close } = await render();
    expect(root.textContent).toContain('Le stock reprend l’opposé.');
    panel.reason.set('   ');
    expect(panel.canSubmit()).toBe(false);
    panel.reason.set('x'.repeat(301));
    expect(panel.canSubmit()).toBe(false);
    panel.reason.set(' Saisie deux fois ');
    await Promise.all([panel.submit(), panel.submit()]);
    expect(send).toHaveBeenCalledExactlyOnceWith('Saisie deux fois');
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('un refus se lit dans ses mots, et garde le motif', async () => {
    const { fixture, panel, root, send, close } = await render();
    send.mockRejectedValueOnce(httpRefusal('Contre-passez d’abord F-2.'));
    panel.reason.set('Erreur');
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('d’abord F-2');
    expect(panel.reason()).toBe('Erreur');
    expect(close).not.toHaveBeenCalled();
  });
});
