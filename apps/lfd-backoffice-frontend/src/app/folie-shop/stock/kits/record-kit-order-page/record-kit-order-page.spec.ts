import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { LOCATIONS } from '../../__tests__/stock-fixture';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { ARCHIVED, heldAt, RECIPE, VIRTUAL } from '../__tests__/kit-fixture';
import { KitsService } from '../data/kits.service';
import { RecordKitOrderPage } from './record-kit-order-page';

const STOCK = [
  heldAt('FS-MUG', { bin_a: 7 }),
  heldAt('FS-CAP', { bin_a: 5 }),
  heldAt('FS-BOX', { bin_a: 2 }),
];

async function render(
  query: { readonly recette?: string; readonly geste?: string } = {},
  stock = STOCK,
) {
  const record = vi.fn(async (_operation: string, _payload: unknown, _key: string) => ({
    id: 'kor_1',
  }));
  const at = vi.fn(async (_id: string) => stock);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: KitsService,
        useValue: {
          record,
          recipes: async (status: string) => (status === 'active' ? [RECIPE, VIRTUAL] : [ARCHIVED]),
        },
      },
      { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
      { provide: StockLevelsService, useValue: { at } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(RecordKitOrderPage);
  for (const [name, value] of Object.entries(query)) {
    fixture.componentRef.setInput(name, value);
  }
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, record, at, navigate };
}

describe('RecordKitOrderPage', () => {
  it('le seul entrepôt est pris ; dit combien c’est possible, puis assemble', async () => {
    const { fixture, page, root, record, navigate } = await render({ recette: 'kit_1' });
    expect(page.locationId()).toBe('loc_w');
    page.binId.set('bin_a');
    page.quantity.set(3);
    await settled(fixture);
    expect(root.querySelector('[data-possible]')?.textContent).toContain('jusqu’à 3 kits');
    await page.record();
    expect(record.mock.calls[0]?.slice(0, 2)).toEqual([
      'assemble',
      { recipeId: 'kit_1', locationId: 'loc_w', binId: 'bin_a', quantity: 3 },
    ]);
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/assemblages', 'kor_1']);
  });

  it('au-delà du possible, dit ce qui manque et n’envoie rien', async () => {
    const { fixture, page, root, record } = await render({ recette: 'kit_1' });
    page.binId.set('bin_a');
    page.quantity.set(4);
    await settled(fixture);
    expect(page.blockers()[0]).toContain('pas assez de pièces');
    expect(root.textContent).toContain('Il en manque');
    await page.record();
    expect(record).not.toHaveBeenCalled();
  });

  it('une recette archivée ne sert qu’à désassembler', async () => {
    const { page, record } = await render({ recette: 'kit_0', geste: 'disassemble' });
    page.binId.set('bin_a');
    page.quantity.set(2);
    expect(page.blockers()).toEqual([]);
    await page.record();
    expect(record.mock.calls[0]?.[0]).toBe('disassemble');
    page.chooseOperation('assemble');
    expect(page.blockers()[0]).toBe('Choisissez le kit.');
  });

  it('un kit monté à la vente ne se propose pas', async () => {
    const { page } = await render({ recette: 'kit_v' });
    expect(page.blockers()).toContain('Choisissez le kit.');
  });

  it('des composants à deux adresses : propose de les réunir d’abord', async () => {
    const { root } = await render({ recette: 'kit_1' }, [
      heldAt('FS-MUG', { bin_a: 7 }),
      heldAt('FS-CAP', { bin_g: 5 }),
    ]);
    expect(root.querySelector('[data-scattered] a')?.getAttribute('href')).toBe(
      '/folie-shop/stock/rangement',
    );
  });

  it('un refus se montre, garde sa clé, et relit le stock', async () => {
    const { fixture, page, root, record, at } = await render({ recette: 'kit_1' });
    record.mockRejectedValueOnce(httpRefusal('Il n’en reste que 0 de libre.'));
    page.binId.set('bin_a');
    await page.record();
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('que 0 de libre');
    expect(at).toHaveBeenCalledTimes(2);
    await page.record();
    expect(record.mock.calls[1]?.[2]).toBe(record.mock.calls[0]?.[2]);
  });
});
