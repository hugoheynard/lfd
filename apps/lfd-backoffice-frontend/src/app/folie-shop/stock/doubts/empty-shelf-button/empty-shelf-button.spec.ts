import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { StockDoubtsService } from '../data/stock-doubts.service';
import { EmptyShelfButton } from './empty-shelf-button';

const SHELF = { warehouseId: 'loc_w', binId: 'bin_a', binCode: 'A-03-2', sku: 'FS-A-M' };

async function render() {
  const raise = vi.fn(async () => undefined);
  const refused = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: StockDoubtsService, useValue: { raise } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused } },
    ],
  });
  const fixture = TestBed.createComponent(EmptyShelfButton);
  fixture.componentRef.setInput('shelf', SHELF);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, button: fixture.componentInstance, root, raise, refused };
}

describe('EmptyShelfButton', () => {
  it('signale l’étagère de l’entrepôt, et le montre', async () => {
    const { fixture, button, root, raise } = await render();
    await button.raise();
    await fixture.whenStable();
    expect(raise).toHaveBeenCalledWith({ locationId: 'loc_w', binId: 'bin_a', sku: 'FS-A-M' });
    expect(root.querySelector('[data-raised]')).not.toBeNull();
    fixture.componentRef.setInput('shelf', { ...SHELF, sku: 'FS-B-S' });
    await fixture.whenStable();
    expect(root.querySelector('[data-raised]')).toBeNull();
  });

  it('refusé, garde le bouton et les mots du serveur', async () => {
    const { fixture, button, root, raise, refused } = await render();
    const refusal = httpRefusal('« Annecy » n’est pas un entrepôt.');
    raise.mockRejectedValueOnce(refusal);
    await button.raise();
    await fixture.whenStable();
    expect(refused).toHaveBeenCalledWith(refusal, 'L’étagère vide n’a pas pu être signalée.');
    expect(root.querySelector('[data-empty-shelf]')).not.toBeNull();
  });

  it('dans une ligne cliquable, n’ouvre pas la ligne', async () => {
    const { root } = await render();
    const row = vi.fn();
    const parent = document.createElement('div');
    parent.addEventListener('click', row);
    parent.append(root);
    root.querySelector<HTMLButtonElement>('[data-empty-shelf]')?.click();
    expect(row).not.toHaveBeenCalled();
  });
});
