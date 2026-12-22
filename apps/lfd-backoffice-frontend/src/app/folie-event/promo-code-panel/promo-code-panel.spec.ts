import { TestBed } from '@angular/core/testing';
import type {
  DeclareFolieEventPromoCodePayload,
  FolieEventPromoCodeView,
  ReviseFolieEventPromoCodePayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { ticketType } from '../__tests__/after-sale-fixtures';
import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { promoCode } from '../__tests__/promo-fixtures';
import { plain } from '../__tests__/refund-fixtures';
import { SalesService } from '../data/sales.service';
import { PromoCodePanel } from './promo-code-panel';

const EVENT = event({ ticketTypes: [ticketType(1000), ticketType(2000, { hidden: true })] });

async function render(held: FolieEventPromoCodeView | null = null) {
  const declarePromoCode = vi.fn(
    async (_id: string, _payload: DeclareFolieEventPromoCodePayload) => undefined,
  );
  const revisePromoCode = vi.fn(
    async (_id: string, _code: string, _payload: ReviseFolieEventPromoCodePayload) => undefined,
  );
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: SalesService, useValue: { declarePromoCode, revisePromoCode } },
    ],
  });
  const fixture = TestBed.createComponent(PromoCodePanel);
  fixture.componentRef.setInput('data', { event: EVENT, held });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const panel = fixture.componentInstance;
  return { fixture, panel, root, declarePromoCode, revisePromoCode, close };
}

describe('PromoCodePanel', () => {
  it('crée un code une fois les lettres, la remise et un tarif donnés', async () => {
    const { panel, declarePromoCode, close } = await render();
    panel.set({ code: ' NOEL25 ', percent: 20 });
    expect(panel.canSubmit()).toBe(false);
    panel.target('tt_1000', true);
    expect(panel.canSubmit()).toBe(true);
    await panel.submit();
    expect(declarePromoCode).toHaveBeenCalledExactlyOnceWith('ev_1', {
      code: 'NOEL25',
      percentOff: 20,
      amountOffCents: null,
      ticketTypeIds: ['tt_1000'],
      maxUses: null,
      validFrom: null,
      validUntil: null,
    });
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('dit qu’un tarif caché s’ouvre avec le code', async () => {
    const { root } = await render();
    const [open, hidden] = [...root.querySelectorAll('fold-checkbox')].map(plain);
    expect(open).not.toContain('caché');
    expect(hidden).toContain('il s’ouvre à qui saisit le code');
  });

  it('à la modification, les lettres se lisent et rien ne part sans changement', async () => {
    const { panel, root, revisePromoCode } = await render(promoCode());
    expect(root.querySelector<HTMLInputElement>('fold-input input')?.readOnly).toBe(true);
    expect(panel.canSubmit()).toBe(false);
    panel.target('tt_1000', false);
    expect(panel.canSubmit()).toBe(false);
    panel.target('tt_1000', true);
    panel.set({ maxUses: 80 });
    await panel.submit();
    expect(revisePromoCode).toHaveBeenCalledExactlyOnceWith(
      'ev_1',
      'pc_1',
      expect.objectContaining({ maxUses: 80, percentOff: 20 }),
    );
    expect(revisePromoCode.mock.calls[0]?.[2]).not.toHaveProperty('code');
  });

  it('retire de l’envoi un tarif qui n’existe plus, et le dit', async () => {
    const { panel, root, revisePromoCode } = await render(
      promoCode({ ticketTypeIds: ['tt_gone', 'tt_1000'] }),
    );
    expect(plain(root.querySelector('[data-gone]'))).toContain('1 tarif visé n’existe plus');
    await panel.submit();
    expect(revisePromoCode.mock.calls[0]?.[2].ticketTypeIds).toEqual(['tt_1000']);
  });

  it('une heure qui n’existe pas bloque l’envoi avec un message', async () => {
    const { fixture, panel, root } = await render(promoCode());
    panel.set({ untilDay: '2030-03-31', untilTime: '02:30' });
    await fixture.whenStable();
    expect(plain(root.querySelector('[data-window-problem]'))).toContain('n’existe pas');
    expect(panel.canSubmit()).toBe(false);
  });

  it('un refus reste dans le panneau, la saisie avec', async () => {
    const { fixture, panel, root, revisePromoCode, close } = await render(promoCode());
    revisePromoCode.mockRejectedValueOnce(refusal('Le code a déjà servi 12 fois.'));
    panel.set({ maxUses: 3 });
    await panel.submit();
    await fixture.whenStable();
    expect(plain(root.querySelector('[data-refusal]'))).toContain('Le code a déjà servi 12 fois.');
    expect(panel.draft().maxUses).toBe(3);
    expect(close).not.toHaveBeenCalled();
  });
});
