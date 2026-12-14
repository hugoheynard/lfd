import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../notify.service';
import { productView } from '../__tests__/product-fixture';
import { EMPTY_LOCALIZED_DRAFT } from '../data/localized-draft';
import { ProductsService } from '../data/products.service';
import { ProductAddressCard, seoPayloadOf } from './product-address-card';

describe('seoPayloadOf', () => {
  it('efface un texte vidé dans les trois langues', () => {
    expect(seoPayloadOf({ fr: ' T-shirt bio ', en: '', it: '' }, EMPTY_LOCALIZED_DRAFT)).toEqual({
      title: { fr: 'T-shirt bio' },
      description: null,
    });
  });
});

describe('ProductAddressCard', () => {
  it('montre les anciennes adresses, et n’envoie qu’une adresse changée', async () => {
    const changeSlug = vi.fn(async () => {});
    TestBed.configureTestingModule({
      providers: [
        { provide: ProductsService, useValue: { changeSlug } },
        { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(ProductAddressCard);
    fixture.componentRef.setInput(
      'product',
      productView({ slug: 't-shirt-folie', formerSlugs: ['t-shirt-folie-noir'] }),
    );
    fixture.componentRef.setInput('editable', true);
    await fixture.whenStable();
    const card = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-former-slugs]')?.textContent).toContain('t-shirt-folie-noir');

    await card.changeSlug();
    expect(changeSlug).not.toHaveBeenCalled();
    card.slug.set(' tee-folie ');
    await card.changeSlug();
    expect(changeSlug).toHaveBeenCalledWith('p_tshirt', 'tee-folie');
  });
});
