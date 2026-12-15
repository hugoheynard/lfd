import { TestBed } from '@angular/core/testing';
import type { FolieShopPackingListColumns } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PackingColumnsForm } from './packing-columns-form';

async function render(headers: readonly string[] | null) {
  const fixture = TestBed.createComponent(PackingColumnsForm);
  fixture.componentRef.setInput('headers', headers);
  const sent: FolieShopPackingListColumns[] = [];
  fixture.componentInstance.submitted.subscribe((columns) => sent.push(columns));
  await fixture.whenStable();
  return { form: fixture.componentInstance, root: fixture.nativeElement as HTMLElement, sent };
}

describe('PackingColumnsForm', () => {
  it('attend le carton, les pièces, et de quoi reconnaître l’article', async () => {
    const { form, sent } = await render(['CTN', 'QTY', 'SKU']);
    form.submit();
    form.choose('carton', 'CTN');
    form.choose('pieces', 'QTY');
    form.submit();
    expect(sent).toEqual([]);
    form.choose('code', 'QTY');
    expect(form.problem()).toContain('deux fois');
    form.choose('code', 'SKU');
    form.submit();
    expect(sent).toEqual([
      {
        carton: 'CTN',
        pieces: 'QTY',
        code: 'SKU',
        supplierReference: null,
        size: null,
        colour: null,
      },
    ]);
  });

  it('sans les en-têtes, laisse taper leur nom', async () => {
    const { root } = await render(null);
    expect(root.querySelector('fold-listbox')).toBeNull();
    expect(root.querySelectorAll('fold-input')).toHaveLength(6);
  });
});
