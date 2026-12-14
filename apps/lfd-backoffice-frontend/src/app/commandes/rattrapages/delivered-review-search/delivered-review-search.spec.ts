import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { CatalogItemView } from '@lfd/contracts';
import { FoldComboboxComponent, type FoldSelectOption } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { DeliveredReviewSearch, type SearchPick } from './delivered-review-search';

/**
 * La recherche de la barre (SPEC § 4) : les articles du bon d'abord, avec
 * leur commandé et leur parti ; ceux du catalogue absents du bon, « + Ajouter
 * en plus » ; insensible aux accents ; choisir une ligne défait « modifiées
 * seulement ».
 */

const item = (sku: string, name: string): CatalogItemView => ({
  sku,
  name,
  unitPriceMillicents: 100_000,
  vatRate: 5.5,
  family: null,
  category: null,
  saleUnit: 'piece',
});

function render() {
  const fixture = TestBed.createComponent(DeliveredReviewSearch);
  fixture.componentRef.setInput('lines', [
    { sku: 'CRO-1', productName: 'Croissant', ordered: 35, delivered: 31, replaced: false },
    { sku: 'PAC-1', productName: 'Pain au chocolat', ordered: 25, delivered: 25, replaced: true },
  ]);
  fixture.componentRef.setInput('catalog', [
    item('CRO-1', 'Croissant'),
    item('CER-1', 'Pain aux céréales'),
  ]);
  fixture.componentRef.setInput('onlyChanged', true);
  fixture.detectChanges();
  const combobox = fixture.debugElement.query(By.css('[data-review-search]'))
    .componentInstance as FoldComboboxComponent<SearchPick>;
  return { fixture, combobox };
}

describe('DeliveredReviewSearch', () => {
  it('propose les lignes du bon puis le catalogue hors bon, filtré sans accents', () => {
    const { combobox } = render();
    const options = combobox.options();
    expect(options.map((option) => option.value.info)).toEqual([
      'Commandé 35 · parti 31',
      'Commandé 25 · parti 25 · remplacé',
      '+ Ajouter en plus',
    ]);
    const filter = combobox.filter();
    expect(typeof filter).toBe('function');
    if (typeof filter === 'function') {
      const names = (term: string): string[] =>
        options
          .filter((option: FoldSelectOption<SearchPick>) => filter(option, term))
          .map((option) => option.label);
      expect(names('cere')).toEqual(['Pain aux céréales']);
      expect(names('PAIN')).toEqual(['Pain au chocolat', 'Pain aux céréales']);
      expect(names('')).toEqual([]);
    }
  });

  it('choisir une ligne mène à elle et défait « modifiées seulement » ; un article hors bon s’ajoute', () => {
    const { fixture, combobox } = render();
    const went: string[] = [];
    const added: (string | null)[] = [];
    fixture.componentInstance.goToLine.subscribe((sku) => went.push(sku));
    fixture.componentInstance.addExtra.subscribe((sku) => added.push(sku));
    const [croissant, , cereales] = combobox.options();
    combobox.selectionChange.emit(croissant!.value);
    combobox.selectionChange.emit(cereales!.value);
    expect(went).toEqual(['CRO-1']);
    expect(added).toEqual(['CER-1']);
    expect(fixture.componentInstance.onlyChanged()).toBe(false);
  });
});
