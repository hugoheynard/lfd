import { TestBed } from '@angular/core/testing';
import type { DeliveredReviewNoteLineFiguresView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import type { ReviewRowInput } from '../delivered-review-input';
import type { GestureInput } from '../delivered-review-gestures';
import { DeliveredReviewGestures } from './delivered-review-gestures';

/** La liste des gestes d'une ligne : repliés en une ligne, un seul ouvert, lisible sans le droit. */

const ARTICLE = {
  sku: 'PAI-1',
  productName: 'Pain sandwich',
  saleUnit: 'piece' as const,
  ordered: 50,
  handedOver: 50,
};
const VALUES = {
  quantity: 10,
  mode: 'offered',
  value: null,
  reasonCode: 'damaged_goods',
  reasonNote: '',
} as const;
const OFFERED: GestureInput = { ...VALUES, key: 1, origin: { kind: 'in_place' }, original: VALUES };
const HALF_VALUES = { ...VALUES, mode: 'percent', value: 5_000 } as const;
const HALF: GestureInput = {
  ...HALF_VALUES,
  key: 2,
  quantity: 12,
  origin: { kind: 'moved', orderId: 'ord_788', orderNumber: 'ORD-788' },
  original: HALF_VALUES,
};
const ADDED: GestureInput = {
  ...VALUES,
  key: 3,
  quantity: 5,
  origin: { kind: 'added' },
  original: null,
};

const FIGURES: DeliveredReviewNoteLineFiguresView = {
  sku: 'PAI-1',
  productName: 'Pain sandwich',
  saleUnit: 'piece',
  quantity: 50,
  orderedQuantity: 50,
  deliveredQuantity: 50,
  missingQuantity: 0,
  replacedQuantity: 0,
  unreplacedQuantity: 0,
  unitPriceMillicents: 95_200,
  effectCents: 0,
  ledger: [],
  replacement: null,
  noteGestures: [
    {
      ...HALF_VALUES,
      quantity: 12,
      sku: 'PAI-1',
      chainUnitMillicents: 95_200,
      unitPriceMillicents: 47_600,
      amountCents: 571,
    },
  ],
};

async function render(gestures: readonly GestureInput[], canEdit = true) {
  const fixture = TestBed.createComponent(DeliveredReviewGestures);
  const row: ReviewRowInput = {
    sku: 'PAI-1',
    delivered: 50,
    reason: null,
    replacement: null,
    gestures,
  };
  fixture.componentRef.setInput('article', ARTICLE);
  fixture.componentRef.setInput('row', row);
  fixture.componentRef.setInput('figures', FIGURES);
  fixture.componentRef.setInput('departed', '50 partis : la phrase du serveur');
  fixture.componentRef.setInput('canEdit', canEdit);
  const emitted: ReviewRowInput[] = [];
  let current = row;
  fixture.componentInstance.rowChange.subscribe((change) => {
    const value = change(current);
    current = value;
    emitted.push(value);
    fixture.componentRef.setInput('row', value);
  });
  const page = fixture.nativeElement as HTMLElement;
  document.body.append(page);
  await fixture.whenStable();
  const click = async (selector: string, at = 0): Promise<void> => {
    page.querySelectorAll<HTMLButtonElement>(selector)[at]?.click();
    await fixture.whenStable();
  };
  return { page, emitted, click };
}

const words = (element: Element | null | undefined): string =>
  (element?.textContent ?? '').replace(/\s+/gu, ' ').trim();

describe('DeliveredReviewGestures', () => {
  it('trois gestes tiennent en trois lignes, chacun sa provenance et son montant servi', async () => {
    const { page } = await render([OFFERED, HALF, ADDED]);
    expect(words(page.querySelector('[data-review-departed]'))).toBe(
      '50 partis : la phrase du serveur',
    );
    const labels = [...page.querySelectorAll('[data-review-gesture-label]')].map(words);
    expect(labels).toEqual(['10 offerts', '12 à −50 %', '5 offerts']);
    const origins = [...page.querySelectorAll('[data-review-gesture-origin]')].map(words);
    expect(origins).toEqual(['déjà sur le bon', 'repris d’ORD-788, modifié']);
    // Seul le geste que l'aperçu a chiffré porte un montant.
    expect([...page.querySelectorAll('[data-review-gesture-amount]')].map(words)).toEqual([
      '5,71 € HT',
    ]);
    expect(page.querySelector('app-delivered-review-gesture')).toBeNull();
  });

  it('« Modifier » en ouvre un, et le clavier y entre ; « Terminé » le replie', async () => {
    const { page, click } = await render([OFFERED, HALF]);
    await click('[data-review-gesture-edit]', 1);
    expect(page.querySelectorAll('app-delivered-review-gesture')).toHaveLength(1);
    expect(page.querySelector('[data-review-gesture="2"]')?.contains(document.activeElement)).toBe(
      true,
    );
    await click('[data-review-gesture-done]');
    expect(page.querySelector('app-delivered-review-gesture')).toBeNull();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Modifier : 12 à −50 %');
  });

  it('« Ajouter un geste » ouvre le nouveau ; « Retirer » enlève le bon', async () => {
    const { page, emitted, click } = await render([OFFERED, HALF]);
    await click('[data-review-gesture-add]');
    expect(emitted.at(-1)?.gestures.map(({ key }) => key)).toEqual([1, 2, 3]);
    expect(
      page.querySelector('[data-review-gesture="3"] app-delivered-review-gesture'),
    ).not.toBeNull();
    // Incomplet, il n'a pas de résumé : le formulaire dit seul ce qui manque.
    expect(page.querySelectorAll('[data-review-gesture-label]')).toHaveLength(2);
    await click('[data-review-gesture-done]');
    expect(
      page.querySelector('[data-review-gesture="3"] app-delivered-review-gesture'),
    ).not.toBeNull();
    await click('[data-review-gesture="1"] [data-review-gesture-remove]');
    expect(emitted.at(-1)?.gestures.map(({ key }) => key)).toEqual([2, 3]);
  });

  it('au cinquième, on n’ajoute plus', async () => {
    const five = [1, 2, 3, 4, 5].map((key) => ({ ...ADDED, key }));
    const { page } = await render(five);
    expect(page.querySelector('[data-review-gesture-add]')).toBeNull();
    expect(words(page.querySelector('[data-review-gesture-full]'))).toContain('Cinq gestes');
  });

  it('sans le droit, les gestes se lisent, sans un bouton', async () => {
    const { page } = await render([OFFERED, HALF], false);
    expect(page.querySelectorAll('[data-review-gesture-label]')).toHaveLength(2);
    expect(page.querySelectorAll('button')).toHaveLength(0);
  });
});
