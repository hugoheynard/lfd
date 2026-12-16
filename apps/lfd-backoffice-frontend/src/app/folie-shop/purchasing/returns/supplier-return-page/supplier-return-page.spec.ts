import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopSupplierReturnView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../../stock/__tests__/settled';
import { panelsDouble } from '../../../stock/receiving/__tests__/receipt-fixture';
import { grant, READ, WRITE } from '../../__tests__/purchasing-fixture';
import type { ReasonPanelData } from '../../reason-panel/reason-panel';
import { RETURN, SHIPPED_RETURN } from '../__tests__/return-fixture';
import { SupplierReturnsService } from '../data/supplier-returns.service';
import { SupplierReturnPage } from './supplier-return-page';

async function render(
  supplierReturn: FolieShopSupplierReturnView,
  granted: readonly StaffPermission[] = WRITE,
) {
  TestBed.resetTestingModule();
  const api = {
    one: vi.fn(async () => supplierReturn),
    refuse: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
    valueOf: vi.fn(() => new Promise(() => undefined)),
  };
  const panels = panelsDouble(undefined);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      panels.provider,
      {
        provide: NotifyService,
        useValue: { success: () => {}, error: () => {}, refused: () => {} },
      },
      { provide: SupplierReturnsService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(SupplierReturnPage);
  fixture.componentRef.setInput('id', 'ret_1');
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { page: fixture.componentInstance, root, api, open: panels.open };
}

const GESTURES = '[data-ship], [data-abandon], [data-credit], [data-refuse]';

describe('SupplierReturnPage', () => {
  it('sans le droit de la valeur, ni carte, ni appel, ni avoir : le refus reste possible', async () => {
    const { root, api } = await render(SHIPPED_RETURN);
    expect(root.querySelector('app-return-value-card')).toBeNull();
    expect(api.valueOf).not.toHaveBeenCalled();
    expect(root.querySelector('[data-credit]')).toBeNull();
    expect(root.querySelector('[data-credit-held]')).not.toBeNull();
    expect(root.querySelector('[data-refuse]')).not.toBeNull();
  });

  it('avec le droit de la valeur, la lit une fois le retour expédié, et propose l’avoir', async () => {
    const granted: readonly StaffPermission[] = [
      ...WRITE,
      'folie_shop_stock_value:read',
      'folie_shop_stock_value:write',
    ];
    expect((await render(RETURN, granted)).api.valueOf).not.toHaveBeenCalled();
    const { root, api } = await render(SHIPPED_RETURN, granted);
    expect(api.valueOf).toHaveBeenCalledWith('ret_1');
    expect(root.querySelector('[data-credit]')).not.toBeNull();
  });

  it('constate un refus avec la réponse du fournisseur, puis relit', async () => {
    const { page, api, open } = await render(SHIPPED_RETURN);
    await page.refuse(SHIPPED_RETURN);
    const data = open.mock.calls[0]?.[1].data as ReasonPanelData;
    expect(data.explanation).toContain('en perte');
    await data.send('Garantie expirée');
    expect(api.refuse).toHaveBeenCalledWith('ret_1', 'Garantie expirée');
    expect(api.one).toHaveBeenCalledTimes(2);
  });

  it('vide, ne s’expédie pas ; soldé ou lu sans écrire, aucun geste', async () => {
    const empty = await render({ ...RETURN, lines: [], pieces: 0 });
    expect(empty.root.querySelector<HTMLButtonElement>('[data-ship]')?.disabled).toBe(true);
    const settledReturn = await render({
      ...SHIPPED_RETURN,
      status: 'settled',
      outcome: 'refused',
      refusalReason: 'Garantie expirée',
    });
    expect(settledReturn.root.textContent).toContain('Garantie expirée');
    expect(settledReturn.root.querySelector(GESTURES)).toBeNull();
    expect((await render(RETURN, READ)).root.querySelector(GESTURES)).toBeNull();
  });
});
