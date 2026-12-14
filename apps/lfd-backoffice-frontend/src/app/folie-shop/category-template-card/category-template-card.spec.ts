import { TestBed } from '@angular/core/testing';
import type { FolieShopCategoryTemplate } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { CategoryTemplateCard, templateOf } from './category-template-card';

describe('CategoryTemplateCard', () => {
  it('range les axes dans l’ordre canonique, quel que soit l’ordre des clics', async () => {
    const fixture = TestBed.createComponent(CategoryTemplateCard);
    fixture.componentRef.setInput('template', {
      requiredAxes: [],
      requiresComposition: false,
      defaultParcel: null,
    });
    await fixture.whenStable();
    const card = fixture.componentInstance;
    const saved: FolieShopCategoryTemplate[] = [];
    card.save.subscribe((template) => saved.push(template));

    card.setAxis('colour', true);
    card.setAxis('size', true);
    card.setComposition(true);
    card.submit();
    expect(saved).toEqual([
      { requiredAxes: ['size', 'colour'], requiresComposition: true, defaultParcel: null },
    ]);
  });

  it('refuse d’enregistrer un colis par défaut auquel il manque une dimension', () => {
    const parcel = { lengthMm: 300, widthMm: 250, heightMm: null, weightGrams: 180 };
    expect(templateOf({ axes: [], requiresComposition: false, parcel })).toBeNull();
    expect(
      templateOf({ axes: [], requiresComposition: false, parcel: { ...parcel, heightMm: 20 } }),
    ).toEqual({
      requiredAxes: [],
      requiresComposition: false,
      defaultParcel: { lengthMm: 300, widthMm: 250, heightMm: 20, weightGrams: 180 },
    });
  });
});
