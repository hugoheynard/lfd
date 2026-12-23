import { TestBed } from '@angular/core/testing';
import type {
  FolieEventEventView,
  SetFolieEventBuyerRefundPayload,
  SetFolieEventSibilPayload,
  SetFolieEventTransferPayload,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventAfterSaleCard } from './event-after-sale-card';

async function render(held: FolieEventEventView, editable = true) {
  const setBuyerRefund = vi.fn(
    async (_id: string, _payload: SetFolieEventBuyerRefundPayload): Promise<void> => undefined,
  );
  const setSibil = vi.fn(
    async (_id: string, _payload: SetFolieEventSibilPayload): Promise<void> => undefined,
  );
  const setTransferRules = vi.fn(
    async (_id: string, _payload: SetFolieEventTransferPayload): Promise<void> => undefined,
  );
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: TicketedEventsService, useValue: { setBuyerRefund, setTransferRules, setSibil } },
    ],
  });
  const fixture = TestBed.createComponent(EventAfterSaleCard);
  fixture.componentRef.setInput('event', held);
  fixture.componentRef.setInput('editable', editable);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    card: fixture.componentInstance,
    root,
    setBuyerRefund,
    setTransferRules,
    setSibil,
    changed,
  };
}

describe('EventAfterSaleCard', () => {
  it('permettre le remboursement demande un délai entier, de 0 à 720 heures', async () => {
    const { card } = await render(event());
    expect(card.canSaveRefund()).toBe(false);
    card.refundAllowed.set(true);
    expect(card.canSaveRefund()).toBe(false);
    for (const [hours, accepted] of [
      [0, true],
      [720, true],
      [721, false],
      [-1, false],
      [1.5, false],
    ] as const) {
      card.refundHours.set(hours);
      expect(card.canSaveRefund()).toBe(accepted);
    }
  });

  it('le délai part avec la version vue ; décoché, il n’y en a plus', async () => {
    const { fixture, card, setBuyerRefund, changed } = await render(event());
    card.refundAllowed.set(true);
    card.refundHours.set(48);
    await card.saveRefund();
    expect(setBuyerRefund).toHaveBeenCalledExactlyOnceWith('ev_1', {
      version: 7,
      buyerRefundHoursBefore: 48,
    });
    expect(changed).toHaveBeenCalledOnce();
    fixture.componentRef.setInput('event', event({ version: 8, buyerRefundHoursBefore: 48 }));
    await fixture.whenStable();
    card.refundAllowed.set(false);
    await card.saveRefund();
    expect(setBuyerRefund).toHaveBeenLastCalledWith('ev_1', {
      version: 8,
      buyerRefundHoursBefore: null,
    });
  });

  it('les invitations se permettent en plus, avec la version vue', async () => {
    const { card, setTransferRules, changed } = await render(event());
    expect(card.canSaveTransfer()).toBe(false);
    card.transferInvitations.set(true);
    await card.saveTransfer();
    expect(setTransferRules).toHaveBeenCalledExactlyOnceWith('ev_1', {
      version: 7,
      transferAllowed: true,
      transferInvitations: true,
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('plus rien ne se donne : les invitations se décochent, se figent, et partent à faux', async () => {
    const { fixture, card, root, setTransferRules } = await render(
      event({ transferInvitations: true }),
    );
    const invitations = (): HTMLInputElement | undefined =>
      [...root.querySelectorAll('fold-checkbox')]
        .find((box) => box.textContent?.includes('Les invitations aussi'))
        ?.querySelector('input') ?? undefined;
    expect(invitations()?.checked).toBe(true);
    expect(invitations()?.disabled).toBe(false);
    card.transferAllowed.set(false);
    await fixture.whenStable();
    expect(invitations()?.checked).toBe(false);
    expect(invitations()?.disabled).toBe(true);
    await card.saveTransfer();
    expect(setTransferRules).toHaveBeenCalledExactlyOnceWith('ev_1', {
      version: 7,
      transferAllowed: false,
      transferInvitations: false,
    });
  });

  it('les deux réglages ne partent jamais ensemble : le second attend la version relue', async () => {
    const { fixture, card, setBuyerRefund, setSibil } = await render(event());
    let answer = (): void => undefined;
    setBuyerRefund.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        answer = () => resolve();
      }),
    );
    card.refundAllowed.set(true);
    card.refundHours.set(24);
    card.sibil.set(true);
    const first = card.saveRefund();
    await card.saveSibil();
    expect(setSibil).not.toHaveBeenCalled();
    answer();
    await first;
    await card.saveSibil();
    expect(setSibil).not.toHaveBeenCalled();

    fixture.componentRef.setInput('event', event({ version: 8, buyerRefundHoursBefore: 24 }));
    await fixture.whenStable();
    expect(card.sibil()).toBe(true);
    await card.saveSibil();
    expect(setSibil).toHaveBeenCalledExactlyOnceWith('ev_1', { version: 8, reportsToSibil: true });
  });

  it('un refus reste près de son réglage, et la saisie aussi', async () => {
    const { fixture, card, root, setSibil, changed } = await render(event());
    setSibil.mockRejectedValueOnce(refusal('« Soirée » a été modifié entre-temps.'));
    card.sibil.set(true);
    await card.saveSibil();
    await fixture.whenStable();
    expect(root.querySelector('[data-sibil-refusal]')?.textContent).toContain('entre-temps');
    expect(root.querySelector('[data-refund-refusal]')).toBeNull();
    expect(card.sibil()).toBe(true);
    expect(changed).not.toHaveBeenCalled();
  });

  it('annulé, archivé ou sans le droit : rien ne s’enregistre', async () => {
    for (const [held, editable] of [
      [event({ status: 'cancelled' }), true],
      [event({ status: 'archived' }), true],
      [event(), false],
    ] as const) {
      TestBed.resetTestingModule();
      const { card, root } = await render(held, editable);
      card.sibil.set(true);
      expect(card.canSaveSibil()).toBe(false);
      expect(root.querySelector('[data-save-refund]')).toBeNull();
      expect(root.querySelector('[data-save-sibil]')).toBeNull();
      card.transferAllowed.set(false);
      expect(card.canSaveTransfer()).toBe(false);
      expect(root.querySelector('[data-save-transfer]')).toBeNull();
    }
  });
});
