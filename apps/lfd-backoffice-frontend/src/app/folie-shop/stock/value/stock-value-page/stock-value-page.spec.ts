import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { grantReceiving } from '../../receiving/__tests__/receipt-fixture';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { TEE, VALUE_READ } from '../__tests__/value-fixture';
import { StockValueService } from '../data/stock-value.service';
import { StockValuePage } from './stock-value-page';

const TOTAL = { pieces: 15, valueMillicents: '15000000' };
const AT_LYON = {
  ...TOTAL,
  locationId: 'loc_w',
  locationName: 'Entrepôt de Lyon',
  locationKind: 'warehouse',
};
const ITEM = { sku: 'FS-A-M', article: TEE, ...TOTAL };

async function render(jour?: string, past = vi.fn(async (): Promise<unknown> => undefined)) {
  const current = vi.fn(async () => ({
    total: TOTAL,
    locations: [AT_LYON],
    count: 1,
    items: [{ ...ITEM, locations: [AT_LYON] }],
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(VALUE_READ),
      { provide: StockValueService, useValue: { current, past } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(StockValuePage);
  fixture.componentRef.setInput('jour', jour);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { page: fixture.componentInstance, root, current, past, navigate };
}

describe('StockValuePage', () => {
  it('sans jour, dit la valeur de maintenant, par emplacement et par article', async () => {
    const { root, current, past } = await render();
    expect(current).toHaveBeenCalledWith({ offset: 0, limit: 50 });
    expect(past).not.toHaveBeenCalled();
    expect(root.querySelector('[data-total]')?.textContent).toMatch(/150,00.*15 pièces/su);
    expect(root.textContent).toContain('T-shirt Folie, M, Noir');
    expect(root.textContent).toContain('Entrepôt de Lyon : 15');
  });

  it('un jour passé se lit par article, et le dit', async () => {
    const past = vi.fn(async () => ({ day: '2025-03-31', total: TOTAL, count: 1, items: [ITEM] }));
    const { root, current } = await render('2025-03-31', past);
    expect(past).toHaveBeenCalledWith('2025-03-31', { offset: 0, limit: 50 });
    expect(current).not.toHaveBeenCalled();
    expect(root.textContent).toContain('Le 31 mars 2025 au soir');
    expect(root.querySelector('[data-no-places]')).not.toBeNull();
    expect(root.querySelector('[data-now]')).not.toBeNull();
  });

  it('un jour refusé garde les mots du serveur, jamais « aucune pièce »', async () => {
    const past = vi.fn(async () => Promise.reject(httpRefusal('Choisissez un jour passé.')));
    const { root } = await render('2999-01-01', past);
    expect(root.textContent).toContain('Choisissez un jour passé.');
    expect(root.textContent).not.toContain('Aucune pièce');
  });

  it('le jour choisi va dans l’adresse', async () => {
    const { page, navigate } = await render();
    await page.show('2025-03-31');
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/valeur'], {
      queryParams: { jour: '2025-03-31' },
    });
  });
});
