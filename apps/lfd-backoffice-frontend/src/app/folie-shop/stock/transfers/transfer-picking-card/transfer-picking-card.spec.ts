import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { StockDoubtsService } from '../../doubts/data/stock-doubts.service';
import { panelsDouble } from '../../receiving/__tests__/receipt-fixture';
import { BINS, deskDouble, PICKING_LIST, PREPARED, queued } from '../__tests__/transfer-fixture';
import { TransfersService } from '../data/transfers.service';
import { TransferPickingCard } from './transfer-picking-card';

async function render(editable = true) {
  const { desk, provider } = deskDouble(PREPARED);
  const panels = panelsDouble(true);
  const setPicks = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      provider,
      panels.provider,
      { provide: TransfersService, useValue: { setPicks } },
      { provide: StockDoubtsService, useValue: { raise: vi.fn() } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(TransferPickingCard);
  fixture.componentRef.setInput('transfer', PREPARED);
  fixture.componentRef.setInput('list', PICKING_LIST);
  fixture.componentRef.setInput('bins', BINS);
  fixture.componentRef.setInput('editable', editable);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, desk, setPicks, open: panels.open };
}

describe('TransferPickingCard', () => {
  it('montre ce qui reste à prendre, ce qui ne se trouve pas, et ce qui attend', async () => {
    const { fixture, root, desk } = await render();
    expect(root.textContent).toContain('5 pièces sur 7');
    expect(root.querySelector('[data-missing]')?.textContent).toContain('FS-A-M (1 pièce)');
    desk.waiting.set([queued('FS-A-M', 'bin_a')]);
    await fixture.whenStable();
    expect(root.querySelector('[data-waiting]')?.textContent).toContain('+ 1 en attente');
  });

  it('« tout pris » pose le total de l’adresse, pas ce qui s’ajoute', async () => {
    const { card, desk, setPicks } = await render();
    await card.takeAll();
    expect(setPicks).toHaveBeenCalledWith('trf_1', [
      { binId: 'bin_a', sku: 'FS-A-M', quantity: 4 },
    ]);
    expect(desk.refresh).toHaveBeenCalled();
  });

  it('rien ne se note à la main tant que des lectures attendent', async () => {
    const { fixture, card, root, desk, setPicks } = await render();
    desk.holdsBack.set('1 lecture attend.');
    await fixture.whenStable();
    expect(root.querySelector<HTMLButtonElement>('[data-take]')?.disabled).toBe(true);
    expect(root.querySelector('[data-correct-held]')?.textContent).toContain('1 lecture attend.');
    await card.takeAll();
    expect(setPicks).not.toHaveBeenCalled();
  });

  it('corrige une adresse, ou en choisit une autre', async () => {
    const { card, open } = await render();
    await card.correct(null);
    expect(open.mock.calls[0]?.[1].data).toMatchObject({ sku: null, bin: null, bins: BINS });
  });

  it('signale vide l’étagère où il reste à prendre, pas celle où tout est pris', async () => {
    const { root } = await render();
    const labels = [...root.querySelectorAll('[data-empty-shelf]')].map((button) =>
      button.getAttribute('aria-label'),
    );
    expect(labels).toEqual(['Signaler l’étagère A-03-2 vide, article FS-A-M']);
  });

  it('en lecture seule, aucun geste de prélèvement', async () => {
    const { root } = await render(false);
    expect(
      root.querySelector('[data-take], [data-correct], [data-take-all], [data-empty-shelf]'),
    ).toBeNull();
  });
});
