import { TestBed } from '@angular/core/testing';
import type { FolieEventRefundTrackingView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { plain, refundTracking } from '../__tests__/refund-fixtures';
import { RefundsService } from '../data/refunds.service';
import { RefundTrackingCard } from './refund-tracking-card';

const ASIDE = {
  purchaseId: 'pu_9',
  buyerName: 'Ada Lovelace',
  failures: 5,
  lastError: 'La carte est fermée.',
  setAsideAt: '2030-01-06T11:00:00.000Z',
};

async function render(held: FolieEventRefundTrackingView, canWrite = true, failing = false) {
  const tracking = vi.fn(async (_id: string) => held);
  if (failing) {
    tracking.mockRejectedValueOnce(refusal('Panne.'));
  }
  const retry = vi.fn(async (_cancellation: string, _purchase: string) => undefined);
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [provider, { provide: RefundsService, useValue: { tracking, retry } }],
  });
  const fixture = TestBed.createComponent(RefundTrackingCard);
  fixture.componentRef.setInput('eventId', 'ev_1');
  fixture.componentRef.setInput('canWrite', canWrite);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, redraw, tracking, retry, changed };
}

describe('RefundTrackingCard', () => {
  it('n’existe pas sans annulation payante', async () => {
    const { root } = await render(
      refundTracking({ cancellation: null, treatedPurchases: 0, remainingPurchases: 0 }),
    );
    expect(root.querySelector('fold-card')).toBeNull();
  });

  it('dit les commandes traitées sur le total, et l’argent demandé et rendu', async () => {
    const { root } = await render(refundTracking());
    const progress = plain(root.querySelector('[data-progress]'));
    expect(progress).toContain('3 sur 10 commandes');
    expect(progress).toContain('90,00 €');
    expect(progress).toContain('60,00 €');
    expect(root.querySelector('[data-starting]')).toBeNull();
  });

  it('annonce le premier passage tant que rien n’est traité', async () => {
    const { root } = await render(refundTracking({ treatedPurchases: 0, lastProgressAt: null }));
    expect(plain(root.querySelector('[data-starting]'))).toContain('dans les cinq minutes');
    expect(plain(root.querySelector('[data-progress]'))).toContain('Aucun encore');
  });

  it('n’annonce aucun passage quand tout ce qui reste est mis de côté', async () => {
    const { root } = await render(
      refundTracking({ treatedPurchases: 0, remainingPurchases: 1, setAside: [ASIDE] }),
    );
    expect(root.querySelector('[data-starting]')).toBeNull();
  });

  it('relance une commande mise de côté, et prévient la page', async () => {
    const { root, redraw, retry, changed } = await render(refundTracking({ setAside: [ASIDE] }));
    expect(plain(root.querySelector('[data-set-aside]'))).toContain('La carte est fermée.');
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(retry).toHaveBeenCalledExactlyOnceWith('ca_1', 'pu_9');
    expect(changed).toHaveBeenCalledOnce();
  });

  it('garde le refus d’une relance à l’écran', async () => {
    const { card, root, redraw, retry, changed } = await render(
      refundTracking({ setAside: [ASIDE] }),
    );
    retry.mockRejectedValueOnce(refusal('Cette commande n’est plus à relancer.'));
    await card.retry('pu_9');
    await redraw();
    expect(plain(root.querySelector('[data-refusal]'))).toContain('n’est plus à relancer');
    expect(changed).not.toHaveBeenCalled();
  });

  it('sans le droit d’écrire, pas de « Relancer »', async () => {
    const { root } = await render(refundTracking({ setAside: [ASIDE] }), false);
    expect(root.querySelector('[data-set-aside]')).not.toBeNull();
    expect(root.querySelector('[data-retry]')).toBeNull();
  });

  it('se relit après un geste ailleurs, et réessaie un échec', async () => {
    const { fixture, root, redraw, tracking } = await render(refundTracking(), true, true);
    expect(root.querySelector('fold-empty-state')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('[data-retry-load]')?.click();
    await redraw();
    expect(root.querySelector('[data-progress]')).not.toBeNull();
    fixture.componentRef.setInput('revision', 1);
    await redraw();
    expect(tracking).toHaveBeenCalledTimes(3);
  });
});
