import { TestBed } from '@angular/core/testing';
import type { CancelFolieEventEventPayload } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { CancelEventPanel } from './cancel-event-panel';

async function render() {
  const cancel = vi.fn(async (_id: string, _payload: CancelFolieEventEventPayload) => undefined);
  const close = vi.fn();
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: TicketedEventsService, useValue: { cancel } },
    ],
  });
  const fixture = TestBed.createComponent(CancelEventPanel);
  fixture.componentRef.setInput('data', { event: event({ status: 'published', version: 9 }) });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, cancel, close, notify };
}

describe('CancelEventPanel', () => {
  it('ne s’envoie pas sans motif', async () => {
    const { panel, cancel } = await render();
    expect(panel.canSubmit()).toBe(false);
    panel.reason.set('   ');
    expect(panel.canSubmit()).toBe(false);
    await panel.submit();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('envoie le motif rogné avec la version vue, et ferme sur true', async () => {
    const { panel, cancel, close, notify } = await render();
    panel.reason.set(' Orage annoncé ');
    await panel.submit();
    expect(cancel).toHaveBeenCalledExactlyOnceWith('ev_1', {
      version: 9,
      reason: 'Orage annoncé',
    });
    expect(notify.success).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('garde le refus de l’API dans le panneau, et la saisie', async () => {
    const { fixture, panel, root, cancel, close } = await render();
    cancel.mockRejectedValueOnce(refusal('Des billets sont vendus : remboursez d’abord.'));
    panel.reason.set('Orage');
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('remboursez d’abord');
    expect(panel.reason()).toBe('Orage');
    expect(close).not.toHaveBeenCalled();
  });
});
