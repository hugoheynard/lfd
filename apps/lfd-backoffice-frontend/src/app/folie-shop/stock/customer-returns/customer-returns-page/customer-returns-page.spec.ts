import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopCustomerReturnView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { RETURN } from '../__tests__/customer-return-fixture';
import { CustomerReturnsService } from '../data/customer-returns.service';
import { CustomerReturnsPage } from './customer-returns-page';

async function render(
  answer: (ref: string | null) => Promise<readonly FolieShopCustomerReturnView[]>,
  granted: readonly StaffPermission[] = STOCK_WRITE,
) {
  const list = vi.fn(answer);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: CustomerReturnsService, useValue: { list } },
    ],
  });
  const fixture = TestBed.createComponent(CustomerReturnsPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, list };
}

describe('CustomerReturnsPage', () => {
  it('vide, explique pourquoi au lieu de sembler cassée', async () => {
    const { root } = await render(async () => []);
    expect(root.querySelector('[data-not-connected]')?.textContent).toContain('il est normal');
    expect(root.textContent).toContain('Aucun retour pour l’instant');
    expect(root.querySelector('[data-record]')).not.toBeNull();
  });

  it('compte les pièces contrôlées, et cherche une ligne de commande', async () => {
    const { fixture, page, root, list } = await render(async (ref) =>
      ref === null ? [RETURN] : [],
    );
    expect(root.querySelector('tbody')?.textContent).toMatch(/RC-2020-0001.*4.*1er mars 2020/su);
    page.typed.set(' WEB-9 ');
    await page.search();
    await settled(fixture);
    expect(list.mock.calls.at(-1)).toEqual(['WEB-9']);
    expect(root.textContent).toContain('Aucun retour pour « WEB-9 »');
    await page.showAll();
    expect(list.mock.calls.at(-1)).toEqual([null]);
  });

  it('en lecture seule, n’enregistre pas ; une panne se dit', async () => {
    const { root } = await render(
      () => Promise.reject(new Error('réseau')),
      ['folie_shop_stock:read'],
    );
    expect(root.querySelector('[data-record]')).toBeNull();
    expect(root.textContent).toContain('Impossible de charger les retours');
  });
});
