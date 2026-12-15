import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { DeliveredReviewNoteLineFiguresView } from '@lfd/contracts';
import { FoldChoiceGroupComponent, FoldNumberInputComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import {
  closeGesture,
  offerKept,
  openGesture,
  reviewInputOf,
  type ReviewInputState,
  type ReviewRowInput,
} from '../delivered-review-input';
import { draftPayloadOf, inputOfDraft } from '../delivered-review-draft';
import {
  basisPointsOf,
  DeliveredReviewGesture,
  eurosOf,
  millicentsOf,
  percentOf,
} from './delivered-review-gesture';

/**
 * Le bloc du geste commercial (`plan-geste-commercial.md`, § 4) : la saisie
 * se traduit dans les unités du contrat, aucun prix n'est calculé à l'écran,
 * le refus du serveur se lit tel quel, et le geste suit la revue jusqu'au
 * brouillon.
 */

const ARTICLE = {
  sku: 'CRO-1',
  productName: 'Croissant',
  saleUnit: 'piece' as const,
  ordered: 40,
  handedOver: 40,
};

const GESTURE = {
  quantity: 6,
  mode: 'percent',
  value: 5_000,
  reasonCode: 'damaged_goods',
  reasonNote: '',
} as const;

const ROW: ReviewRowInput = {
  sku: 'CRO-1',
  delivered: 40,
  reason: null,
  replacement: null,
  gesture: GESTURE,
};

const FIGURES: DeliveredReviewNoteLineFiguresView = {
  sku: 'CRO-1',
  productName: 'Croissant',
  saleUnit: 'piece',
  quantity: 40,
  orderedQuantity: 40,
  deliveredQuantity: 40,
  missingQuantity: 0,
  replacedQuantity: 0,
  unreplacedQuantity: 0,
  unitPriceMillicents: 95_000,
  effectCents: -285,
  ledger: [],
  replacement: null,
  gestureQuantity: 6,
  chainUnitMillicents: 95_000,
  gestureUnitMillicents: 47_500,
  gestureCents: -285,
};

function render(
  row: ReviewRowInput,
  figures: DeliveredReviewNoteLineFiguresView | null = FIGURES,
  refusal: string | null = null,
) {
  const fixture = TestBed.createComponent(DeliveredReviewGesture);
  fixture.componentRef.setInput('article', ARTICLE);
  fixture.componentRef.setInput('row', row);
  fixture.componentRef.setInput('figures', figures);
  fixture.componentRef.setInput('refusal', refusal);
  fixture.detectChanges();
  const emitted: ReviewRowInput[] = [];
  fixture.componentInstance.rowChange.subscribe((value) => emitted.push(value));
  const page = fixture.nativeElement as HTMLElement;
  const text = page.textContent?.replace(/\s+/gu, ' ') ?? '';
  return { fixture, page, emitted, text };
}

describe('DeliveredReviewGesture', () => {
  it('traduit la saisie dans les unités du contrat, sans arrondi de prix', () => {
    expect(basisPointsOf(35)).toBe(3_500);
    expect(basisPointsOf(12.5)).toBe(1_250);
    expect(percentOf(3_500)).toBe(35);
    expect(millicentsOf(0.62)).toBe(62_000);
    expect(eurosOf(62_000)).toBe(0.62);
    expect(basisPointsOf(null)).toBeNull();
    expect(millicentsOf(null)).toBeNull();
  });

  it('dit les prix et le montant du serveur, tels quels', () => {
    const { page, text } = render(ROW);
    expect(page.querySelector('[data-review-gesture-amount]')?.textContent).toContain('−2,85');
    expect(text).toContain('sur 6');
    expect(page.querySelector('[data-review-gesture-price]')?.textContent).toContain('→');
  });

  it('sans aperçu, ne montre aucun chiffre', () => {
    const { page } = render(ROW, null);
    expect(page.querySelector('[data-review-gesture-amount]')).toBeNull();
    expect(page.querySelector('[data-review-gesture-price]')).toBeNull();
  });

  it('le refus du serveur (le maximum possible) se lit tel quel', () => {
    const message = 'La limite de prix permet au plus −35 % sur cet article (0,62 € HT l’unité).';
    const { page } = render(ROW, FIGURES, message);
    expect(page.querySelector('[data-review-gesture-refused]')?.textContent).toContain(message);
  });

  it('le nombre d’articles n’a pas de maximum à l’écran : le serveur le borne', () => {
    const { fixture } = render(ROW);
    const stepper = fixture.debugElement.query(By.css('[data-review-gesture-quantity]'))
      .componentInstance as FoldNumberInputComponent;
    expect(stepper.max()).toBeUndefined();
  });

  it('un pourcentage tapé part en points de base', () => {
    const { fixture, emitted } = render(ROW);
    const field = fixture.debugElement.query(By.css('[data-review-gesture-percent]'))
      .componentInstance as FoldNumberInputComponent;
    field.value.set(35);
    fixture.detectChanges();
    expect(emitted.at(-1)?.gesture?.value).toBe(3_500);
  });

  it('changer de forme efface la valeur de l’ancienne', () => {
    const { fixture, emitted } = render(ROW);
    const group = fixture.debugElement.query(By.css('[data-review-gesture-mode]'))
      .componentInstance as FoldChoiceGroupComponent;
    group.value.set('unit_price');
    fixture.detectChanges();
    expect(emitted.at(-1)?.gesture).toMatchObject({ mode: 'unit_price', value: null });
  });

  it('« Autre » demande une précision', () => {
    const { page } = render({ ...ROW, gesture: { ...GESTURE, reasonCode: 'other' } });
    expect(page.querySelector('[data-review-gesture-reason-note]')).not.toBeNull();
  });
});

describe('Le geste dans la revue', () => {
  const state = (rows: readonly ReviewRowInput[]): ReviewInputState => ({
    rows,
    extras: [],
    reasonCode: null,
    reason: '',
  });

  it('un geste seul suffit à la revue, et part au contrat', () => {
    const input = reviewInputOf(state([ROW]), [ARTICLE], false);
    expect(input?.gestures).toEqual([
      {
        sku: 'CRO-1',
        quantity: 6,
        mode: 'percent',
        value: 5_000,
        reasonCode: 'damaged_goods',
        reasonNote: '',
      },
    ]);
  });

  it('sans motif, le geste est incomplet : rien ne part à l’aperçu', () => {
    const open = openGesture(closeGesture(ROW));
    expect(reviewInputOf(state([open]), [ARTICLE], false)).toBeNull();
  });

  it('sans geste, l’envoi ne porte pas le champ', () => {
    const { gesture: _gesture, ...plain } = ROW;
    const input = reviewInputOf(state([{ ...plain, delivered: 39 }]), [ARTICLE], false);
    expect(input).not.toBeNull();
    expect(input && 'gestures' in input).toBe(false);
  });

  it('« Offrir l’article laissé » : un geste offert pour les articles laissés', () => {
    const kept = offerKept({ sku: 'CRO-1', delivered: 12, reason: null, replacement: null });
    expect(kept.gesture).toEqual({
      quantity: 12,
      mode: 'offered',
      value: null,
      reasonCode: null,
      reasonNote: '',
    });
  });

  it('le brouillon range le geste et le rend tel quel', () => {
    const payload = draftPayloadOf(state([ROW]), [ARTICLE]);
    expect(payload.gestures).toEqual([
      { sku: 'CRO-1', quantity: 6, mode: 'percent', value: 5_000, reasonCode: 'damaged_goods' },
    ]);
    expect(inputOfDraft(payload, [ARTICLE], 1).state.rows[0]?.gesture).toEqual(ROW.gesture);
  });

  it('un brouillon sans geste se relit sans geste', () => {
    const rows = inputOfDraft({ corrections: [{ sku: 'CRO-1', delivered: 39 }] }, [ARTICLE], 1)
      .state.rows;
    expect(rows[0] && 'gesture' in rows[0]).toBe(false);
  });
});
