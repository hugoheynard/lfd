import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { vocabulariesView } from '../../../__tests__/vocabularies-fixture';
import { VocabulariesService } from '../../../data/vocabularies.service';
import { settled } from '../../../stock/__tests__/settled';
import { grant, READ } from '../../__tests__/purchasing-fixture';
import { READ_CATALOGUE } from '../__tests__/planning-fixture';
import { CatalogueChoices } from '../data/catalogue-choices';
import { CategoryField } from './category-field';

async function render(granted = READ_CATALOGUE, read = vi.fn(async () => vocabulariesView())) {
  TestBed.configureTestingModule({
    providers: [grant(granted), { provide: VocabulariesService, useValue: { read } }],
  });
  const choices = TestBed.runInInjectionContext(() => new CatalogueChoices());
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

  it('sans le droit du catalogue, le dit et n’appelle rien', async () => {
    const { root, read } = await render(READ);
    expect(read).not.toHaveBeenCalled();
    expect(root.querySelector('[data-no-catalogue]')).not.toBeNull();
  });

  it('dit la panne et se relit', async () => {
    const { fixture, root } = await render(
      READ_CATALOGUE,
      vi.fn(async () => vocabulariesView()).mockRejectedValueOnce(new Error('réseau')),
    );
    root.querySelector<HTMLButtonElement>('[data-categories-failed] button')?.click();
    await settled(fixture);
    expect(root.querySelector('fold-combobox')).not.toBeNull();
  });
});
