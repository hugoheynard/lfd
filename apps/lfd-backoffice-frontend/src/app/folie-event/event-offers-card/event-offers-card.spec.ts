import { TestBed } from '@angular/core/testing';
import type {
  FolieEventOfferReportView,
  SetFolieEventOfferQuotaPayload,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { TicketingService } from '../data/ticketing.service';
import { EventOffersCard } from './event-offers-card';

const REPORT: FolieEventOfferReportView = {
  offerQuota: 10,
  offered: { count: 4, valueCents: 5000 },
  cancelledCount: 1,
  byReason: [{ reason: 'press', count: 4, valueCents: 5000 }],
  byStaff: [{ staffUserId: 'st_1', staffName: null, count: 4, valueCents: 5000 }],
};

async function render(canReadReport: boolean, canSetQuota: boolean) {
  const offerReport = vi.fn(async (_id: string) => REPORT);
  const setOfferQuota = vi.fn(
    async (_id: string, _payload: SetFolieEventOfferQuotaPayload) => undefined,
  );
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [provider, { provide: TicketingService, useValue: { offerReport, setOfferQuota } }],
  });
  const fixture = TestBed.createComponent(EventOffersCard);
  fixture.componentRef.setInput('event', event({ offerQuota: 10 }));
  fixture.componentRef.setInput('canReadReport', canReadReport);
  fixture.componentRef.setInput('canSetQuota', canSetQuota);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, offerReport, setOfferQuota, changed };
}

describe('EventOffersCard', () => {
  it('le bilan, par motif et par personne, en euros', async () => {
    const { root, card } = await render(true, false);
    expect(root.querySelector('[data-summary]')?.textContent).toContain('4 offerts sur 10');
    expect(card.byReason()).toEqual([{ key: 'press', label: 'Presse', summary: '4 · 50 €' }]);
    expect(card.byStaff()[0]?.label).toBe('Personne sans nom connu');
  });

  it('sans le droit des inscrits, le bilan n’est pas demandé', async () => {
    const { offerReport, root } = await render(false, true);
    expect(offerReport).not.toHaveBeenCalled();
    expect(root.querySelector('[data-summary]')).toBeNull();
  });

  it('le quota s’enregistre avec la version vue ; vide, il n’en a plus', async () => {
    const { card, setOfferQuota, changed } = await render(false, true);
    expect(card.canSave()).toBe(false);
    card.quota.set(null);
    await card.save();
    expect(setOfferQuota).toHaveBeenCalledExactlyOnceWith('ev_1', {
      version: 7,
      offerQuota: null,
      offerQuotaPerStaff: null,
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('le refus du serveur s’affiche tel quel', async () => {
    const { fixture, card, root, setOfferQuota, changed } = await render(false, true);
    setOfferQuota.mockRejectedValueOnce(
      refusal('Déjà 4 billets offerts : le quota ne descend pas sous 4.'),
    );
    card.quota.set(2);
    await card.save();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('ne descend pas');
    expect(changed).not.toHaveBeenCalled();
  });
});
