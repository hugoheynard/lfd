import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { panelsDouble } from '../../receiving/__tests__/receipt-fixture';
import { COUNT, countDeskDouble, queued } from '../__tests__/count-fixture';
import { countRows } from '../data/count-rows';
import { StockCountsService } from '../data/stock-counts.service';
import { CountLinesCard } from './count-lines-card';

async function render(editable = true) {
  const { desk, provider } = countDeskDouble();
  const panels = panelsDouble(true);
  const recount = vi.fn(
    async (_id: string, _payload: { readonly entryId: string }): Promise<void> => undefined,
  );
  TestBed.configureTestingModule({
    providers: [
      provider,
      panels.provider,
      { provide: StockCountsService, useValue: { recount } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(CountLinesCard);
  fixture.componentRef.setInput('count', COUNT);
  fixture.componentRef.setInput('editable', editable);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, desk, recount, open: panels.open };
}

function rowOf(sku: string) {
  const row = countRows(COUNT, []).find((candidate) => candidate.sku === sku);
  if (row === undefined) {
    throw new Error(`pas de ligne ${sku}`);
  }
  return row;
}

describe('CountLinesCard', () => {
  it('range par état, et montre ce qui attend', async () => {
    const { fixture, card, root, desk } = await render();
    expect(root.textContent).toContain('À compter (1)');
    expect(root.textContent).toContain('À recompter (1)');
    expect(root.textContent).toContain('Compté (2)');
    desk.waiting.set([queued('FS-A')]);
    card.tab.set('recount');
    await fixture.whenStable();
    expect(root.querySelector('[data-recount-badge]')).not.toBeNull();
    expect(root.querySelector('[data-waiting]')).toBeNull();
    card.tab.set('counted');
    await fixture.whenStable();
    expect(root.querySelector('[data-waiting]')?.textContent).toContain('+ 1 en attente');
  });

  it('rien ne se compte à la main tant que des lectures attendent', async () => {
    const { fixture, card, root, desk, open, recount } = await render();
    desk.holdsBack.set('1 lecture attend.');
    await fixture.whenStable();
    expect(root.querySelector('[data-held]')?.textContent).toContain('1 lecture attend.');
    await card.correct(null);
    await card.recount(rowOf('FS-D'));
    expect(open).not.toHaveBeenCalled();
    expect(recount).not.toHaveBeenCalled();
  });

  it('une remise à zéro qui échoue repart sous le même identifiant', async () => {
    const { card, recount } = await render();
    recount.mockRejectedValueOnce(new Error('réseau'));
    await card.recount(rowOf('FS-D'));
    await card.recount(rowOf('FS-D'));
    expect(recount.mock.calls[1]?.[1].entryId).toBe(recount.mock.calls[0]?.[1].entryId);
    await card.recount(rowOf('FS-D'));
    expect(recount.mock.calls[2]?.[1].entryId).not.toBe(recount.mock.calls[0]?.[1].entryId);
  });

  it('réponse perdue mais ligne à zéro : la remise suivante est un autre geste', async () => {
    const { card, desk, recount } = await render();
    recount.mockRejectedValueOnce(new Error('réseau'));
    desk.refresh.mockImplementationOnce(async () => {
      desk.count.set({
        ...COUNT,
        lines: COUNT.lines.map((line) => ({ ...line, counted: null, gap: null })),
      });
      return undefined;
    });
    await card.recount(rowOf('FS-D'));
    await card.recount(rowOf('FS-D'));
    expect(recount.mock.calls[1]?.[1].entryId).not.toBe(recount.mock.calls[0]?.[1].entryId);
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render(false);
    expect(root.querySelector('[data-correct], [data-recount], [data-other]')).toBeNull();
  });
});
