import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { WRITE_OFF } from '../__tests__/write-off-fixture';
import { WriteOffsService } from '../data/write-offs.service';
import { WriteOffsPage } from './write-offs-page';

async function render(granted: readonly StaffPermission[]) {
  const list = vi.fn(async (_status: string) => [WRITE_OFF]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: WriteOffsService, useValue: { list } },
    ],
  });
  const fixture = TestBed.createComponent(WriteOffsPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, list };
}

describe('WriteOffsPage', () => {
  it('montre le motif et l’état ; déclarer suit le droit d’écrire', async () => {
    const { root } = await render(STOCK_WRITE);
    expect(root.textContent).toContain('PER-2020-3');
    expect(root.textContent).toContain('Abîmé');
    expect(root.textContent).not.toContain('€');
    expect(root.querySelector('[data-declare]')).not.toBeNull();
    TestBed.resetTestingModule();
    const reader = await render(['folie_shop_stock:read']);
    expect(reader.root.querySelector('[data-declare]')).toBeNull();
  });

  it('chaque onglet demande son état, et un échec n’est pas un vide', async () => {
    const { fixture, page, root, list } = await render(STOCK_WRITE);
    list.mockRejectedValueOnce(new Error('réseau'));
    page.tab.set('posted');
    await settled(fixture);
    expect(list.mock.calls).toEqual([['all'], ['posted']]);
    expect(root.textContent).toContain('Impossible de charger les pertes');
  });
});
