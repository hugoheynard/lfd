import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { DeliveredReviewNoteLineFiguresView } from '@lfd/contracts';
import { FoldChoiceGroupComponent, FoldNumberInputComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { ReviewRowInput } from '../delivered-review-input';
import type { ReplacementShare } from '../replacement-shares';
import { DeliveredReviewReplacement } from './delivered-review-replacement';

/**
 * Le bloc de remplacement (SPEC § 4) : l'ordre des questions, les manquants
 * et le prix seulement quand les originaux manquent, les montants des cartes
 * et du détail lus à l'aperçu.
 */

const ROW: ReviewRowInput = {
  sku: 'PAC-1',
  delivered: 15,
  reason: null,
  replacement: {
    replacedQuantity: null,
    originalKept: false,
    replacementSku: 'BAG-1',
    replacementUnit: 'piece',
    replacementQuantity: 25,
    pricing: 'replacement',
  },
  gestures: [],
};

const FIGURES: DeliveredReviewNoteLineFiguresView = {
  sku: 'PAC-1',
  productName: 'Pain au chocolat',
  saleUnit: 'piece',
  quantity: 25,
  orderedQuantity: 25,
  deliveredQuantity: 15,
  missingQuantity: 10,
  replacedQuantity: 10,
  unreplacedQuantity: 0,
  unitPriceMillicents: 38_000,
  effectCents: 2_245,
  ledger: [
    { kind: 'not_invoiced', quantity: 10, amountCents: -380 },
    {
      kind: 'replacement',
      sku: 'BAG-1',
      productName: 'Baguette tradition',
      saleUnit: 'piece',
      quantity: 25,
      unitPriceMillicents: 105_000,
      originalKept: false,
      pricing: 'replacement',
      amountCents: 2_625,
    },
  ],
  replacement: {
    sku: 'BAG-1',
    productName: 'Baguette tradition',
    saleUnit: 'piece',
    quantity: 25,
    unitPriceMillicents: 105_000,
    originalKept: false,
    missingQuantity: 10,
    asOrderedCents: 380,
    atReplacementPriceCents: 2_625,
  },
};

function render(
  row: ReviewRowInput,
  figures: DeliveredReviewNoteLineFiguresView = FIGURES,
  refusal: string | null = null,
  share: ReplacementShare | null = null,
) {
  const fixture = TestBed.createComponent(DeliveredReviewReplacement);
  fixture.componentRef.setInput('article', {
    sku: 'PAC-1',
    productName: 'Pain au chocolat',
    saleUnit: 'piece',
    ordered: 25,
    handedOver: 25,
  });
  fixture.componentRef.setInput('row', row);
  fixture.componentRef.setInput('figures', figures);
  fixture.componentRef.setInput('refusal', refusal);
  fixture.componentRef.setInput('share', share);
  fixture.componentRef.setInput('catalog', []);
  fixture.detectChanges();
  const emitted: ReviewRowInput[] = [];
  fixture.componentInstance.rowChange.subscribe((change) => emitted.push(change(row)));
  const text = (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/gu, ' ') ?? '';
  return { fixture, page: fixture.nativeElement as HTMLElement, emitted, text };
}

describe('DeliveredReviewReplacement', () => {
  it('pose les questions dans l’ordre : remplaçant, originaux chez le client, manquants, prix, détail', () => {
    const { text } = render(ROW);
    const order = [
      'Livré à la place',
      'Les pains au chocolat commandés sont-ils chez le client ?',
      '10 pains au chocolat manquants',
      'À quel prix facturer les 25 baguettes tradition ?',
      '10 pains au chocolat non facturés',
      'Ce n’était pas un remplacement',
    ].map((part) => text.indexOf(part));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('n’offre aucun stepper des manquants : seul « dont remplacés » s’ajoute au remplaçant', () => {
    const { page } = render(ROW);
    // Le remplaçant, et « dont remplacés » : jamais un « manquants » à saisir.
    expect(page.querySelectorAll('fold-number-input')).toHaveLength(2);
  });

  /**
   * Régression ORD-656 : 12 commandés, 0 parti, 9 remplacés, 3 jamais livrés.
   * Le « dont remplacés » se borne et se pré-remplit sur le serveur.
   */
  it('ORD-656 : « dont remplacés » borné par le serveur, et les non livrés du serveur', () => {
    const ord656 = { ...ROW, delivered: 0 };
    const { page, text, fixture, emitted } = render(ord656, {
      ...FIGURES,
      quantity: 12,
      orderedQuantity: 12,
      deliveredQuantity: 0,
      missingQuantity: 12,
      replacedQuantity: 9,
      unreplacedQuantity: 3,
    });
    expect(text).toContain('12 pains au chocolat manquants');
    expect(text).toContain('3 non livrés');
    const stepper = fixture.debugElement.query(By.css('[data-review-replaced-quantity]'))
      .componentInstance as FoldNumberInputComponent;
    expect(stepper.value()).toBe(9);
    expect(stepper.max()).toBe(12);
    stepper.value.set(40);
    fixture.detectChanges();
    expect(emitted.at(-1)?.replacement?.replacedQuantity).toBe(12);
    expect(page.querySelector('[data-review-unreplaced]')).not.toBeNull();
  });

  it('un remplaçant en partie offert : « 1 payé, 2 offerts », et le prix de la part payée', () => {
    const { page, text } = render(ROW, FIGURES, null, { paid: 1, offered: 2 });
    expect(page.querySelector('[data-review-replacement-share]')?.textContent).toBe(
      '1 payé, 2 offerts : ce qui remplace un article offert est offert.',
    );
    expect(text).toContain('À quel prix facturer la part payée ?');
    expect(page.querySelector('[data-review-pricing]')).not.toBeNull();
  });

  it('un remplaçant tout offert ne demande aucun prix ; sans cadeau, aucune phrase', () => {
    const { page } = render(ROW, FIGURES, null, { paid: 0, offered: 2 });
    expect(page.querySelector('[data-review-pricing]')).toBeNull();
    expect(page.querySelector('[data-review-replacement-share]')?.textContent).toContain(
      '2 offerts',
    );
    expect(render(ROW).page.querySelector('[data-review-replacement-share]')).toBeNull();
  });

  it('écrit les manquants du serveur, même quand la saisie en dirait d’autres', () => {
    const { text } = render(ROW, { ...FIGURES, missingQuantity: 4 });
    expect(text).toContain('4 pains au chocolat manquants');
  });

  /** Régression ORD-656 : un brouillon refusé (`too_many_replaced`) perdait son stepper. */
  it('un remplacement refusé reste corrigeable', () => {
    const typed = { ...ROW, replacement: { ...ROW.replacement!, replacedQuantity: 9 } };
    const fixture = TestBed.createComponent(DeliveredReviewReplacement);
    fixture.componentRef.setInput('article', {
      sku: 'PAC-1',
      productName: 'Pain au chocolat',
      saleUnit: 'piece',
      ordered: 12,
      handedOver: 12,
    });
    fixture.componentRef.setInput('row', typed);
    fixture.componentRef.setInput('figures', null);
    fixture.componentRef.setInput('catalog', []);
    fixture.componentRef.setInput('refusal', 'Trop de remplacés : 3 manquent au plus.');
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const emitted: ReviewRowInput[] = [];
    fixture.componentInstance.rowChange.subscribe((change) => emitted.push(change(typed)));
    const stepper = fixture.debugElement.query(By.css('[data-review-replaced-quantity]'))
      .componentInstance as FoldNumberInputComponent;
    expect(stepper.value()).toBe(9);
    expect(stepper.max()).toBeUndefined();
    expect(stepper.disabled()).toBe(false);
    expect(page.querySelector('[data-review-missing]')).toBeNull();
    expect(page.querySelector('[data-review-missing-refused]')?.textContent?.trim()).toBe(
      'Trop de remplacés : 3 manquent au plus.',
    );
    stepper.value.set(3);
    fixture.detectChanges();
    expect(emitted.at(-1)?.replacement?.replacedQuantity).toBe(3);
  });

  it('rien ne manque et les originaux ne sont pas gardés : le refus du serveur, tel quel', () => {
    const { page } = render(
      ROW,
      { ...FIGURES, missingQuantity: 0 },
      'Baissez « Parti » : aucun pain au chocolat ne manque.',
    );
    expect(page.querySelector('[data-review-missing-refused]')?.textContent?.trim()).toBe(
      'Baissez « Parti » : aucun pain au chocolat ne manque.',
    );
  });

  it('les cartes du prix portent les montants de l’aperçu', () => {
    const { text } = render(ROW);
    expect(text).toMatch(/3,80\s€/u);
    expect(text).toMatch(/26,25\s€/u);
    expect(text).toContain('au prix des baguettes tradition');
  });

  it('gardés : ni manquants ni prix ; choisir « Non » rend les originaux manquants', () => {
    const kept = { ...ROW, replacement: { ...ROW.replacement!, originalKept: true } };
    const { fixture, page, emitted } = render(kept);
    expect(page.querySelector('[data-review-missing]')).toBeNull();
    expect(page.querySelector('[data-review-pricing]')).toBeNull();
    const group = fixture.debugElement.query(By.css('[data-review-original-fate]'))
      .componentInstance as FoldChoiceGroupComponent;
    group.value.set('gone');
    fixture.detectChanges();
    expect(emitted.at(-1)?.replacement?.originalKept).toBe(false);
  });

  it('choisir le prix des originaux le pose sur CE remplacement', () => {
    const { fixture, emitted } = render(ROW);
    const group = fixture.debugElement.query(By.css('[data-review-pricing]'))
      .componentInstance as FoldChoiceGroupComponent;
    group.value.set('as_ordered');
    fixture.detectChanges();
    expect(emitted.at(-1)?.replacement?.pricing).toBe('as_ordered');
  });
});
