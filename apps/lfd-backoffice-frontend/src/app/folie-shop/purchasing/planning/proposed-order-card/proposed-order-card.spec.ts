import { TestBed } from '@angular/core/testing';
import type { FolieShopProposedOrderView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { SUPPLIER, WAREHOUSES } from '../../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import { SuppliersService } from '../../data/suppliers.service';
import { PROPOSED } from '../__tests__/planning-fixture';
import { ProposedOrderCard } from './proposed-order-card';

async function render(order: FolieShopProposedOrderView = PROPOSED, editable = true) {
  TestBed.configureTestingModule({
    providers: [
      { provide: SuppliersService, useValue: { list: async () => [SUPPLIER] } },
      { provide: PurchasingReferencesService, useValue: { warehouses: async () => WAREHOUSES } },
    ],
  });
  const fixture = TestBed.createComponent(ProposedOrderCard);
  fixture.componentRef.setInput('order', order);
  fixture.componentRef.setInput('editable', editable);
  const drafted = vi.fn();
  fixture.componentInstance.drafted.subscribe(drafted);
  await settled(fixture);
  return {
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    drafted,
  };
}

describe('ProposedOrderCard', () => {
  it('dit d’où vient chaque quantité, les cartons et le surplus', async () => {
    const { root } = await render();
    expect(root.textContent).toContain(
      '47 à vendre (2,5 par semaine sur 75 jours de délai puis 8 semaines à couvrir) − 27 en stock',
    );
    expect(root.textContent).toContain('5 prévues au plan');
    expect(root.textContent).toContain('+ 4');
    expect(root.querySelector('[data-packs]')?.textContent).toContain(
      '3 cartons TS-12 (36 pièces), 5 pièces hors carton',
    );
    expect(root.querySelector('[data-brought]')?.textContent).toContain('FS-A-S');
    expect(root.textContent).toContain('2 semaines de ventes seulement.');
  });

  it('n’envoie que les articles cochés dont on a besoin', async () => {
    const { card, drafted } = await render();
    card.draft();
    expect(drafted).toHaveBeenLastCalledWith({
      supplierId: 'sup_1',
      warehouseId: 'loc_w',
      skus: ['FS-A-M', 'FS-CAP'],
    });
    card.picked.set(new Set(['FS-CAP']));
    card.draft();
    expect(drafted.mock.lastCall?.[0].skus).toEqual(['FS-CAP']);
    card.picked.set(new Set());
    expect(card.canDraft()).toBe(false);
  });

  it('sans fournisseur connu, le demande avant de créer', async () => {
    const { card, root, drafted } = await render({ ...PROPOSED, supplier: null });
    expect(root.querySelector('[data-no-source]')).not.toBeNull();
    card.draft();
    expect(drafted).not.toHaveBeenCalled();
    card.supplierId.set('sup_1');
    card.draft();
    expect(drafted).toHaveBeenCalledOnce();
  });

  it('au-delà de 200 articles, en retient 200 et le dit', async () => {
    const lines = PROPOSED.lines
      .slice(0, 1)
      .flatMap((line) =>
        Array.from({ length: 201 }, (_, index) => ({ ...line, sku: `FS-${String(index)}` })),
      );
    const { card, root } = await render({ ...PROPOSED, lines });
    expect(card.picked().size).toBe(200);
    expect(card.canDraft()).toBe(true);
    expect(root.querySelector('[data-max]')).not.toBeNull();
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render(PROPOSED, false);
    expect(root.querySelector('[data-draft], input[type="checkbox"]')).toBeNull();
  });
});
