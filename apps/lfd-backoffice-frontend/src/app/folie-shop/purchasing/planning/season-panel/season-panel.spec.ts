import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { httpRefusal } from '../../../stock/transfers/__tests__/http-refusal';
import { SEASON } from '../__tests__/planning-fixture';
import { SeasonsService } from '../data/seasons.service';
import { SeasonPanel, type SeasonPanelData } from './season-panel';

async function render(data: SeasonPanelData) {
  const declare = vi.fn(async (_details: unknown, _key: string) => ({ id: 'sea_new' }));
  const change = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: SeasonsService, useValue: { declare, change } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(SeasonPanel);
  fixture.componentRef.setInput('data', data);
  await fixture.whenStable();
  return {
    fixture,
    panel: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    declare,
    change,
    close,
  };
}

describe('SeasonPanel', () => {
  it('crée la saison une fois les quatre dates saisies', async () => {
    const { panel, declare, close } = await render({ season: null });
    panel.code.set(' pe27 ');
    await panel.submit();
    expect(declare).not.toHaveBeenCalled();
    panel.buyingFrom.set('2026-09-01');
    panel.buyingTo.set('2027-02-28');
    panel.salesFrom.set('2027-03-01');
    panel.salesTo.set('2027-08-31');
    await panel.submit();
    expect(declare).toHaveBeenCalledWith(
      {
        code: 'PE27',
        buyingFrom: '2026-09-01',
        buyingTo: '2027-02-28',
        salesFrom: '2027-03-01',
        salesTo: '2027-08-31',
      },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledWith('sea_new');
  });

  it('corrige sans recréer, et garde le refus du serveur sous les yeux', async () => {
    const { fixture, panel, root, declare, change, close } = await render({ season: SEASON });
    change.mockRejectedValueOnce(httpRefusal('Les dates ne se suivent pas.'));
    panel.salesTo.set('2027-02-01');
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('ne se suivent pas');
    expect(close).not.toHaveBeenCalled();
    await panel.submit();
    expect(declare).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith('sea_1');
  });
});
