import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { FolieEventPromoCodeView } from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent, FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { ticketType } from '../__tests__/after-sale-fixtures';
import { event, notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { promoCode } from '../__tests__/promo-fixtures';
import { plain } from '../__tests__/refund-fixtures';
import { SalesService } from '../data/sales.service';
import { PromoCodePanel } from '../promo-code-panel/promo-code-panel';
import { PromoCodesCard } from './promo-codes-card';

const EVENT = event({ ticketTypes: [ticketType(1000, { name: { fr: 'Plein tarif' } })] });

async function render(
  held: readonly FolieEventPromoCodeView[] = [promoCode()],
  editable = true,
  closedWith?: true,
) {
  const promoCodes = vi.fn(async (_id: string) => held);
  const archivePromoCode = vi.fn(async (_id: string, _code: string) => undefined);
  const open = vi.fn(() => ({ closed: Promise.resolve(closedWith) }));
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      { provide: SalesService, useValue: { promoCodes, archivePromoCode } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(PromoCodesCard);
  fixture.componentRef.setInput('event', EVENT);
  fixture.componentRef.setInput('editable', editable);
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  const card = fixture.componentInstance;
  return { fixture, card, root, redraw, promoCodes, archivePromoCode, open };
}

describe('PromoCodesCard', () => {
  it('dit la remise, les tarifs par leur nom, les utilisations et la fenêtre de Paris', async () => {
    const { root } = await render([
      promoCode({
        ticketTypeIds: ['tt_1000', 'tt_gone'],
        validFrom: '2030-01-10T21:00:00.000Z',
        overused: 1,
      }),
      promoCode({ id: 'pc_2', percentOff: null, amountOffCents: 500, maxUses: null }),
    ]);
    const [percent, amount] = [...root.querySelectorAll('[data-code]')].map(plain);
    expect(percent).toContain('NOEL25');
    expect(percent).toContain('−20 %');
    expect(percent).toContain('Plein tarif, tarif retiré');
    expect(percent).toContain('12 sur 50');
    expect(percent).toMatch(/À partir du .*10 janv\. 2030.*22:00/u);
    expect(percent).toContain('un paiement arrivé tard a repris le code au-delà du maximum');
    expect(amount).toContain('−5,00 €');
    expect(amount).not.toContain('sur 50');
    expect(amount).toContain('Sans limite de dates');
    expect(amount).not.toContain('paiement arrivé tard');
  });

  it('range les archivés à part, sans geste', async () => {
    const { root } = await render([promoCode({ archivedAt: '2030-01-05T10:00:00.000Z' })]);
    expect(root.querySelector('[data-code]')).toBeNull();
    expect(plain(root.querySelector('fold-empty-state'))).toContain('Aucun code en service');
    expect(plain(root.querySelector('[data-archived]'))).toContain('Codes archivés (1)');
    expect(root.querySelector('[data-edit]')).toBeNull();
  });

  it('en lecture seule, ne propose rien', async () => {
    const { root } = await render([promoCode()], false);
    expect(root.querySelector('[data-create], [data-edit], [data-archive]')).toBeNull();
  });

  it('ouvre le panneau, et se relit seulement si quelque chose a changé', async () => {
    const saved = await render([promoCode()], true, true);
    await saved.card.open(null);
    expect(saved.open).toHaveBeenCalledExactlyOnceWith(PromoCodePanel, {
      data: { event: EVENT, held: null },
    });
    expect(saved.promoCodes).toHaveBeenCalledTimes(2);
    TestBed.resetTestingModule();
    const dismissed = await render();
    await dismissed.card.open(promoCode());
    expect(dismissed.promoCodes).toHaveBeenCalledOnce();
  });

  it('n’archive qu’une fois confirmé, puis se relit', async () => {
    const { fixture, root, redraw, archivePromoCode, promoCodes } = await render();
    const button = root.querySelector<HTMLButtonElement>('[data-archive]');
    expect(button?.getAttribute('aria-label')).toBe('Archiver le code NOEL25');
    button?.click();
    await redraw();
    expect(archivePromoCode).not.toHaveBeenCalled();
    expect(plain(root)).toContain('Il ne reviendra pas');
    fixture.debugElement
      .query(By.directive(FoldInlineConfirmComponent))
      .triggerEventHandler('confirmed', '');
    await redraw();
    expect(archivePromoCode).toHaveBeenCalledExactlyOnceWith('ev_1', 'pc_1');
    expect(promoCodes).toHaveBeenCalledTimes(2);
  });

  it('garde un refus à l’écran', async () => {
    const { card, root, redraw, archivePromoCode } = await render();
    archivePromoCode.mockRejectedValueOnce(refusal('Cet événement est archivé.'));
    await card.archive(promoCode());
    await redraw();
    expect(plain(root.querySelector('[data-refusal]'))).toContain('Cet événement est archivé.');
  });

  it('un échec de lecture se dit et se réessaie', async () => {
    const { card, root, redraw, promoCodes } = await render();
    promoCodes.mockRejectedValueOnce(refusal('Panne.'));
    await card.load();
    await redraw();
    expect(plain(root)).toContain('n’ont pas pu être lus');
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(root.querySelector('[data-code]')).not.toBeNull();
  });
});
