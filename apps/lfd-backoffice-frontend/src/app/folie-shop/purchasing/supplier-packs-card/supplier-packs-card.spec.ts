import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../stock/__tests__/settled';
import { PACK, SUPPLIER } from '../__tests__/purchasing-fixture';
import { SuppliersService } from '../data/suppliers.service';
import { SupplierPacksCard } from './supplier-packs-card';

async function render(editable: boolean) {
  TestBed.resetTestingModule();
  const packs = vi.fn(async () => [PACK]);
  const archivePack = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [{ provide: SuppliersService, useValue: { packs, archivePack } }],
  });
  const fixture = TestBed.createComponent(SupplierPacksCard);
  fixture.componentRef.setInput('supplier', SUPPLIER);
  fixture.componentRef.setInput('editable', editable);
  await settled(fixture);
  return {
    fixture,
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    packs,
    archivePack,
  };
}

describe('SupplierPacksCard', () => {
  it('dit le contenu et le total de chaque carton', async () => {
    const { root } = await render(false);
    expect(root.textContent).toContain('FS-A-S × 4 ; FS-A-M × 8');
    expect(root.textContent).toContain('12');
    expect(root.querySelector('[data-archive-pack]')).toBeNull();
    expect(root.querySelector('[data-new-pack]')).toBeNull();
  });

  it('archive puis relit, et n’archive pas deux fois un carton archivé', async () => {
    const { fixture, card, root, packs, archivePack } = await render(true);
    expect(root.querySelector('[data-archive-pack]')).not.toBeNull();
    await card.archive(PACK);
    expect(archivePack).toHaveBeenCalledWith('pack_1');
    expect(packs).toHaveBeenCalledTimes(2);
    card.tab.set('archived');
    await settled(fixture);
    expect(packs).toHaveBeenLastCalledWith('sup_1', 'archived');
    expect(root.querySelector('[data-archive-pack]')).toBeNull();
  });
});
