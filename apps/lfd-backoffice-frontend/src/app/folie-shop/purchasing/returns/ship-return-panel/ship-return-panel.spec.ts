import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { httpRefusal } from '../../../stock/transfers/__tests__/http-refusal';
import { RETURN } from '../__tests__/return-fixture';
import { SupplierReturnsService } from '../data/supplier-returns.service';
import { ShipReturnPanel } from './ship-return-panel';

async function render() {
  const api = {
    one: vi.fn(async () => RETURN),
    ship: vi.fn(async (): Promise<void> => undefined),
  };
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: SupplierReturnsService, useValue: api },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ShipReturnPanel);
  fixture.componentRef.setInput('data', { supplierReturn: RETURN });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, api, close };
}

describe('ShipReturnPanel', () => {
  it('récapitule, dit que c’est sans retour, et n’expédie qu’une fois', async () => {
    const { panel, root, api, close } = await render();
    expect(root.textContent).toContain('sans retour possible');
    expect(root.textContent).toContain('Abîmés de Lyon, QUARANTAINE');
    await Promise.all([panel.submit(), panel.submit()]);
    expect(api.ship).toHaveBeenCalledExactlyOnceWith('ret_1');
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('changé entre-temps, se relit et se confirme à nouveau avant de partir', async () => {
    const { panel, api } = await render();
    const lines = RETURN.lines.map((line) => ({ ...line, pieces: 9 }));
    api.one.mockResolvedValue({ ...RETURN, lines, pieces: 9 });
    await panel.submit();
    expect(api.ship).not.toHaveBeenCalled();
    expect(panel.changed()).toBe(true);
    await panel.submit();
    expect(api.ship).toHaveBeenCalledTimes(1);
  });

  it('une pièce promise ailleurs : le refus se lit dans ses mots', async () => {
    const { fixture, panel, root, api, close } = await render();
    api.ship.mockRejectedValueOnce(httpRefusal('Il n’en reste que 2 de libres.'));
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('que 2 de libres');
    expect(close).not.toHaveBeenCalled();
  });
});
