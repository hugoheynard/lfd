import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopWebSourceView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import {
  grantReceiving,
  panelsDouble,
  STOCK_WRITE,
} from '../../receiving/__tests__/receipt-fixture';
import { CLOSED_SHOP, OPEN_SHOP } from '../__tests__/online-fixture';
import { WebSourcesService } from '../data/web-sources.service';
import { WebSourcesPage } from './web-sources-page';

async function render(
  answer: () => Promise<readonly FolieShopWebSourceView[]> = async () => [CLOSED_SHOP, OPEN_SHOP],
  granted: readonly StaffPermission[] = STOCK_WRITE,
) {
  const list = vi.fn(answer);
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      panels.provider,
      { provide: WebSourcesService, useValue: { list } },
    ],
  });
  const fixture = TestBed.createComponent(WebSourcesPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { page: fixture.componentInstance, root, list, open: panels.open };
}

describe('WebSourcesPage', () => {
  it('dit que la boutique en ligne n’est pas branchée, et ce que chaque boutique ouvre', async () => {
    const { root } = await render();
    expect(root.querySelector('[data-not-connected]')?.textContent).toContain(
      'pas encore branchée',
    );
    const [closed, open] = [...root.querySelectorAll('tbody tr')].map((row) => row.textContent);
    expect(closed).toMatch(/Annecy.*Non.*Non.*—.*—/su);
    expect(open).toMatch(/Val.*Oui.*Oui.*3.*5/su);
  });

  it('règle une boutique, puis relit', async () => {
    const { page, open, list } = await render();
    await page.edit(CLOSED_SHOP);
    expect(open.mock.calls[0]?.[1].data).toEqual({ shop: CLOSED_SHOP });
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render(undefined, ['folie_shop_stock:read']);
    expect(root.textContent).toContain('Boutique de Val');
    expect(root.querySelector('[data-edit]')).toBeNull();
  });

  it('sans boutique, mène aux emplacements ; une panne se dit', async () => {
    expect((await render(async () => [])).root.textContent).toContain('Aucune boutique en service');
    TestBed.resetTestingModule();
    const { root } = await render(() => Promise.reject(new Error('réseau')));
    expect(root.textContent).toContain('Impossible de charger les boutiques');
  });
});
