import { TestBed } from '@angular/core/testing';
import type { CancelPaidFolieEventEventPayload } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { cancellationPreview } from '../__tests__/after-sale-fixtures';
import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { RefundsService } from '../data/refunds.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { CancelPaidEventPanel } from './cancel-paid-event-panel';

const PREVIEW = cancellationPreview({
  purchases: 40,
  amountCents: 125000,
  tickets: 100,
  usedTickets: 3,
  freeTickets: 12,
  unfulfilledPurchases: 2,
});
const NEWER = cancellationPreview({ purchases: 41, amountCents: 127500, tickets: 102 });

async function render(preview = PREVIEW) {
  const cancelPaid = vi.fn(
    async (_id: string, _payload: CancelPaidFolieEventEventPayload) => undefined,
  );
  const cancellationPreviewOf = vi.fn(async (_id: string) => NEWER);
  const one = vi.fn(async (_id: string) => event({ status: 'published', version: 10 }));
  const close = vi.fn();
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: FoldPanelRef, useValue: { close } },
      {
        provide: RefundsService,
        useValue: { cancelPaid, cancellationPreview: cancellationPreviewOf },
      },
      { provide: TicketedEventsService, useValue: { one } },
    ],
  });
  const fixture = TestBed.createComponent(CancelPaidEventPanel);
  fixture.componentRef.setInput('data', {
    event: event({ status: 'published', version: 9 }),
    preview,
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  /** Le texte, les espaces insécables de l'argent ramenées à des espaces. */
  const text = (selector: string) =>
    root.querySelector(selector)?.textContent?.replace(/\s+/gu, ' ').trim();
  const panel = fixture.componentInstance;
  return {
    fixture,
    panel,
    root,
    text,
    cancelPaid,
    cancellationPreviewOf,
    one,
    close,
    notify,
  };
}

describe('CancelPaidEventPanel', () => {
  it('dit ce qui sera rendu, ce qui reste, et le montant sur le bouton', async () => {
    const { text } = await render();
    expect(text('[data-purchases]')).toBe('40');
    expect(text('[data-tickets]')).toBe('100');
    expect(text('[data-amount]')).toBe('1 250,00 €');
    expect(text('[data-free]')).toBe('12');
    expect(text('[data-used]')).toContain('déjà entrés : 3');
    expect(text('[data-unfulfilled]')).toContain('sans place : 2');
    expect(text('[data-submit]')).toBe('Annuler et rembourser 1 250,00 €');
  });

  it('sans argent à rendre, le bouton ne promet pas de remboursement', async () => {
    const { text, root } = await render(cancellationPreview());
    expect(text('[data-submit]')).toBe('Annuler l’événement');
    expect(root.querySelector('[data-used]')).toBeNull();
    expect(root.querySelector('[data-unfulfilled]')).toBeNull();
  });

  it('ne s’envoie pas sans motif', async () => {
    const { panel, cancelPaid } = await render();
    panel.reason.set('   ');
    expect(panel.canSubmit()).toBe(false);
    await panel.submit();
    expect(cancelPaid).not.toHaveBeenCalled();
  });

  it('envoie la version et le compte lus, et ferme sur true', async () => {
    const { panel, cancelPaid, close, notify } = await render();
    panel.reason.set(' Orage annoncé ');
    await panel.submit();
    expect(cancelPaid).toHaveBeenCalledExactlyOnceWith('ev_1', {
      version: 9,
      reason: 'Orage annoncé',
      purchases: 40,
      amountCents: 125000,
    });
    expect(notify.success).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('après un refus, relit le compte et la version, garde la saisie, et attend un nouveau clic', async () => {
    const { fixture, panel, root, text, cancelPaid, close } = await render();
    cancelPaid.mockRejectedValueOnce(refusal('Des billets ont été vendus depuis l’aperçu.'));
    panel.reason.set('Orage');
    await panel.submit();
    await fixture.whenStable();
    expect(text('[data-refusal]')).toContain('vendus depuis l’aperçu');
    expect(root.querySelector('[data-reread]')).not.toBeNull();
    expect(text('[data-submit]')).toBe('Annuler et rembourser 1 275,00 €');
    expect(panel.reason()).toBe('Orage');
    expect(cancelPaid).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();

    await panel.submit();
    expect(cancelPaid).toHaveBeenLastCalledWith('ev_1', {
      version: 10,
      reason: 'Orage',
      purchases: 41,
      amountCents: 127500,
    });
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('un compte qui ne se relit pas bloque la validation jusqu’à sa relecture', async () => {
    const { fixture, panel, root, cancelPaid, cancellationPreviewOf } = await render();
    cancelPaid.mockRejectedValueOnce(refusal('Compte périmé.'));
    cancellationPreviewOf.mockRejectedValueOnce(new Error('réseau'));
    panel.reason.set('Orage');
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-reread-failed]')).not.toBeNull();
    expect(panel.canSubmit()).toBe(false);
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await fixture.whenStable();
    expect(panel.preview()).toEqual(NEWER);
    expect(panel.canSubmit()).toBe(true);
  });

  it('un événement annulé entre-temps ne se valide plus', async () => {
    const { fixture, panel, root, cancelPaid, one } = await render();
    cancelPaid.mockRejectedValueOnce(refusal('Déjà annulé.'));
    one.mockResolvedValueOnce(event({ status: 'cancelled', version: 10 }));
    panel.reason.set('Orage');
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-moved]')).not.toBeNull();
    expect(panel.canSubmit()).toBe(false);
  });
});
