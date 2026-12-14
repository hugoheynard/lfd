import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FoldViewToggleComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { ReplacementInput } from '../delivered-review-input';
import { DeliveredReviewReplacement } from './delivered-review-replacement';

/**
 * Ce que ce cas tient : la sous-ligne dit ce qu'est devenu l'article
 * d'origine — repris ou laissé au client —, et laissé, elle dit pourquoi le
 * remplaçant s’ajoute à son propre prix.
 */

const REPLACEMENT: ReplacementInput = {
  replacedQuantity: 6,
  originalKept: false,
  replacementSku: 'CER-1',
  replacementUnit: 'piece',
  replacementQuantity: 6,
  reason: null,
};

function render(replacement: ReplacementInput) {
  const fixture = TestBed.createComponent(DeliveredReviewReplacement);
  fixture.componentRef.setInput('article', {
    sku: 'NOI-1',
    productName: 'Pain aux noix',
    saleUnit: 'piece',
    ordered: 6,
    handedOver: 6,
  });
  fixture.componentRef.setInput('replacement', replacement);
  fixture.componentRef.setInput('replacedMax', 6);
  fixture.componentRef.setInput('catalog', []);
  fixture.detectChanges();
  const kept: boolean[] = [];
  fixture.componentInstance.originalKeptChange.subscribe((value) => kept.push(value));
  return { fixture, page: fixture.nativeElement as HTMLElement, kept };
}

describe('DeliveredReviewReplacement — repris ou laissé', () => {
  it('repris par défaut ; choisir « Laissé au client » le dit à la ligne', () => {
    const { fixture, page, kept } = render(REPLACEMENT);
    expect(page.querySelector('[data-review-kept-pricing]')).toBeNull();
    const toggle = fixture.debugElement.query(By.css('[data-review-original-fate]'))
      .componentInstance as FoldViewToggleComponent;
    expect(toggle.value()).toBe('taken_back');

    toggle.value.set('kept');

    expect(kept).toEqual([true]);
  });

  it('repris au prix d’origine : la phrase dit que le client ne paie jamais plus cher', () => {
    const { fixture, page } = render(REPLACEMENT);
    fixture.componentRef.setInput('pricing', 'as_ordered');
    fixture.detectChanges();
    expect(page.querySelector('[data-review-taken-pricing]')?.textContent).toContain(
      'jamais plus cher pour le client',
    );
  });

  it('laissé : la raison du prix du remplaçant est affichée', () => {
    const { page } = render({ ...REPLACEMENT, originalKept: true });
    expect(page.querySelector('[data-review-kept-pricing]')?.textContent).toContain(
      'resté chez le client',
    );
  });
});
