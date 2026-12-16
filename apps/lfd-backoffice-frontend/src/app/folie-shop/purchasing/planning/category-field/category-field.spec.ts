import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { MUGS } from '../../__tests__/directory-fixture';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import { CategoryList } from '../data/category-list';
import { CategoryField } from './category-field';

async function render(read = vi.fn(async () => [MUGS])) {
  TestBed.configureTestingModule({
    providers: [{ provide: PurchasingReferencesService, useValue: { categories: read } }],
  });
  const choices = TestBed.runInInjectionContext(() => new CategoryList());
  void choices.load();
  const fixture = TestBed.createComponent(CategoryField);
  fixture.componentRef.setInput('choices', choices);
  fixture.componentRef.setInput('categoryId', 'cat_mugs');
  await settled(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, read };
}

describe('CategoryField', () => {
  it('nomme la catégorie choisie', async () => {
    expect((await render()).root.querySelector('input')?.value).toBe('Mugs');
  });

  it('dit la panne et se relit', async () => {
    const { fixture, root } = await render(
      vi.fn(async () => [MUGS]).mockRejectedValueOnce(new Error('réseau')),
    );
    root.querySelector<HTMLButtonElement>('[data-categories-failed] button')?.click();
    await settled(fixture);
    expect(root.querySelector('fold-combobox')).not.toBeNull();
  });
});
