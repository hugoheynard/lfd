import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { DeliveredReviewNoteGestureFiguresView } from '@lfd/contracts';
import { FoldChoiceGroupComponent, FoldNumberInputComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { GestureInput } from '../delivered-review-gestures';
import { DeliveredReviewGesture } from './delivered-review-gesture';

/** La saisie d'un geste : des unités du contrat, des prix lus au serveur, aucun maximum ici. */

const GESTURE: GestureInput = {
  key: 1,
  origin: { kind: 'added' },
  original: null,
  quantity: 6,
  mode: 'percent',
  value: 5_000,
  reasonCode: 'damaged_goods',
  reasonNote: '',
};
const FIGURES: DeliveredReviewNoteGestureFiguresView = {
  sku: 'CRO-1',
  quantity: 6,
  mode: 'percent',
  value: 5_000,
  reasonCode: 'damaged_goods',
  reasonNote: '',
  chainUnitMillicents: 95_000,
  unitPriceMillicents: 47_500,
  amountCents: 285,
};

function render(
  gesture: GestureInput = GESTURE,
  figures: DeliveredReviewNoteGestureFiguresView | null = FIGURES,
) {
  const fixture = TestBed.createComponent(DeliveredReviewGesture);
  fixture.componentRef.setInput('article', {
    sku: 'CRO-1',
    productName: 'Croissant',
    saleUnit: 'piece',
    ordered: 40,
    handedOver: 40,
  });
  fixture.componentRef.setInput('gesture', gesture);
  fixture.componentRef.setInput('figures', figures);
  fixture.detectChanges();
  const emitted: GestureInput[] = [];
  fixture.componentInstance.gestureChange.subscribe((change) => emitted.push(change(gesture)));
  return { fixture, page: fixture.nativeElement as HTMLElement, emitted };
}

describe('DeliveredReviewGesture', () => {
  it('dit les deux prix du serveur ; sans aperçu, aucun', () => {
    expect(render().page.querySelector('[data-review-gesture-price]')?.textContent).toMatch(
      /0,95\s€ → 0,475\s€ HT pièce/u,
    );
    expect(render(GESTURE, null).page.querySelector('[data-review-gesture-price]')).toBeNull();
  });

  it('le nombre d’articles n’a pas de maximum à l’écran : le serveur le borne', () => {
    const stepper = render().fixture.debugElement.query(By.css('[data-review-gesture-quantity]'))
      .componentInstance as FoldNumberInputComponent;
    expect(stepper.max()).toBeUndefined();
  });

  it('un pourcentage tapé part en points de base', () => {
    const { fixture, emitted } = render();
    const field = fixture.debugElement.query(By.css('[data-review-gesture-percent]'))
      .componentInstance as FoldNumberInputComponent;
    field.value.set(35);
    fixture.detectChanges();
    expect(emitted.at(-1)?.value).toBe(3_500);
  });

  it('changer de forme efface la valeur de l’ancienne', () => {
    const { fixture, emitted } = render();
    const group = fixture.debugElement.query(By.css('[data-review-gesture-mode]'))
      .componentInstance as FoldChoiceGroupComponent;
    group.value.set('unit_price');
    fixture.detectChanges();
    expect(emitted.at(-1)).toMatchObject({ mode: 'unit_price', value: null });
  });

  it('« Autre » demande une précision', () => {
    const { page } = render({ ...GESTURE, reasonCode: 'other' });
    expect(page.querySelector('[data-review-gesture-reason-note]')).not.toBeNull();
  });
});
