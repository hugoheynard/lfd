import { TestBed } from '@angular/core/testing';
import type { FolieShopTransferView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { panelsDouble } from '../../receiving/__tests__/receipt-fixture';
import {
  ALL_PICKED,
  BINS,
  deskDouble,
  DRAFT,
  PREPARED,
  SHIPPED,
} from '../__tests__/transfer-fixture';
import { TransfersService } from '../data/transfers.service';
import { TransferStepsCard } from './transfer-steps-card';

async function render(transfer: FolieShopTransferView) {
  const { desk, provider } = deskDouble(transfer);
  const panels = panelsDouble(true);
  const api = { prepare: vi.fn(async () => undefined), reopen: vi.fn(async () => undefined) };
  TestBed.configureTestingModule({
    providers: [
      provider,
      panels.provider,
      { provide: TransfersService, useValue: api },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(TransferStepsCard);
  fixture.componentRef.setInput('transfer', transfer);
  fixture.componentRef.setInput('destinationBins', BINS);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, desk, api, open: panels.open };
}

describe('TransferStepsCard', () => {
  it('un brouillon vide ne se prépare pas ; garni, si', async () => {
    const empty = await render({ ...DRAFT, lines: [] });
    await empty.card.prepare();
    expect(empty.api.prepare).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const { card, desk, api } = await render(DRAFT);
    await card.prepare();
    expect(api.prepare).toHaveBeenCalledWith('trf_1');
    expect(desk.refresh).toHaveBeenCalled();
  });

  it('l’expédition dit ce qui la retient, et n’ouvre rien', async () => {
    const { card, root, open } = await render(PREPARED);
    expect(root.querySelector('[data-blockers]')?.textContent).toContain('Pas encore tout pris');
    expect(root.querySelector<HTMLButtonElement>('[data-ship]')?.disabled).toBe(true);
    await card.ship();
    expect(open).not.toHaveBeenCalled();
  });

  it('relit avant le récapitulatif : ce qui a changé ailleurs le retient', async () => {
    const { card, desk, open } = await render(ALL_PICKED);
    desk.refresh.mockImplementationOnce(async () => {
      desk.transfer.set(PREPARED);
      return undefined;
    });
    await card.ship();
    expect(open).not.toHaveBeenCalled();
    desk.transfer.set(ALL_PICKED);
    await card.ship();
    expect(open.mock.calls[0]?.[1].data).toEqual({ gesture: 'ship', transfer: ALL_PICKED });
  });

  it('une lecture gardée sur le poste retient l’expédition et l’annulation, pas la réouverture', async () => {
    const { fixture, card, root, desk, api, open } = await render(ALL_PICKED);
    desk.holdsBack.set('12 lectures d’Ana attendent sa reconnexion sur ce poste.');
    await fixture.whenStable();
    await card.ship();
    await card.cancel();
    expect(open).not.toHaveBeenCalled();
    expect(root.querySelector('[data-cancel-held]')?.textContent).toContain('d’Ana');
    await card.reopen();
    expect(api.reopen).toHaveBeenCalledWith('trf_1');
  });

  it('en route, il se réceptionne malgré un manque, et ne s’annule plus', async () => {
    const { card, root, open } = await render(SHIPPED);
    expect(root.querySelector('[data-cancel]')).toBeNull();
    await card.receive();
    expect(open.mock.calls[0]?.[1].data).toEqual({ transfer: SHIPPED, bins: BINS });
  });
});
