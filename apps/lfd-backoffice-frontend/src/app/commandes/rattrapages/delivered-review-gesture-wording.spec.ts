import type {
  DeliveredReviewMovableOrderView,
  DeliveredReviewNoteLineFiguresView,
} from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import {
  basisPointsOf,
  departedSentence,
  eurosOf,
  gestureLabel,
  gestureReasonLabel,
  gestureRefusalPlaceOf,
  inPlaceSentence,
  millicentsOf,
  movableOrderSentence,
  percentOf,
} from './delivered-review-gesture-wording';
import type { HandedOverArticle } from './handed-over-note';

/** Les mots des gestes : l'unité, la phrase du parti, et l'endroit où redire un refus. */

const article = (sku: string, productName: string): HandedOverArticle => ({
  sku,
  productName,
  saleUnit: 'piece',
  ordered: 50,
  handedOver: 50,
});
const ARTICLES = [article('PAI-0', 'Pain'), article('PAI-1', 'Pain sandwich')];
const offered = { quantity: 10, mode: 'offered', value: null } as const;
const half = { quantity: 10, mode: 'percent', value: 5_000 } as const;
const reason = { reasonCode: 'damaged_goods', reasonNote: '' } as const;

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
  effectCents: -1_428,
  ledger: [],
  replacement: null,
  // Un reste que nulle soustraction ne donnerait : il ne peut venir que du serveur.
  orderPriceQuantity: 31,
  noteGestures: [
    {
      ...offered,
      ...reason,
      sku: 'PAI-1',
      chainUnitMillicents: 95_200,
      unitPriceMillicents: 0,
      amountCents: 0,
    },
    {
      ...half,
      ...reason,
      sku: 'PAI-1',
      chainUnitMillicents: 95_200,
      unitPriceMillicents: 47_600,
      amountCents: 476,
    },
  ],
};

const ORDER: DeliveredReviewMovableOrderView = {
  orderId: 'ord_788',
  orderNumber: 'ORD-788',
  totalHtCents: 0,
  totalCents: 0,
  gestures: [
    {
      ...offered,
      ...reason,
      sku: 'PAI-1',
      quantity: 50,
      chainUnitMillicents: 95_200,
      unitPriceMillicents: 0,
    },
  ],
  refusal: null,
};

describe('les mots des gestes commerciaux', () => {
  it('traduit la saisie dans les unités du contrat', () => {
    expect(basisPointsOf(12.5)).toBe(1_250);
    expect(percentOf(3_500)).toBe(35);
    expect(millicentsOf(0.62)).toBe(62_000);
    expect(eurosOf(62_000)).toBe(0.62);
    expect(basisPointsOf(null)).toBeNull();
    expect(millicentsOf(null)).toBeNull();
  });

  it('résume un geste en quelques mots, au poids comme à la pièce', () => {
    expect(gestureLabel(offered, 'piece')).toBe('10 offerts');
    expect(gestureLabel({ ...offered, quantity: 1 }, 'piece')).toBe('1 offert');
    expect(gestureLabel({ ...offered, quantity: 250 }, 'weight')).toMatch(/^250\sg offert$/u);
    expect(gestureLabel(half, 'piece')).toBe('10 à −50 %');
    expect(gestureLabel({ ...half, value: 1_250 }, 'piece')).toBe('10 à −12,5 %');
    expect(gestureLabel({ ...half, value: null }, 'piece')).toBe('10 à —');
    expect(gestureLabel({ quantity: 5, mode: 'unit_price', value: 47_600 }, 'piece')).toMatch(
      /^5 à 0,476\s€ HT pièce$/u,
    );
    expect(gestureReasonLabel('other', ' écrasés ')).toBe('Autre : écrasés');
    expect(gestureReasonLabel('un_motif_inconnu', '')).toBe('');
  });

  it('découpe le parti avec les chiffres du serveur', () => {
    expect(departedSentence(FIGURES)).toBe('50 partis : 31 au prix normal, 10 offerts, 10 à −50 %');
    expect(departedSentence({ ...FIGURES, noteGestures: [] })).toBeNull();
    expect(inPlaceSentence(ARTICLES[1]!, [{ ...offered, ...reason }])).toBe(
      '50 partis, dont 10 offerts',
    );
  });

  it('dit la part d’une offre cadeau à côté des gestes, sans la confondre avec eux', () => {
    expect(departedSentence({ ...FIGURES, offeredQuantity: 3 })).toMatch(/, 3 en cadeau$/u);
    expect(
      inPlaceSentence({ ...ARTICLES[1]!, handedOverOffered: 3 }, [{ ...offered, ...reason }]),
    ).toBe('50 partis, dont 10 offerts, 3 en cadeau');
  });

  it('nomme la commande à ramener et ses articles', () => {
    expect(movableOrderSentence(ORDER, ARTICLES)).toBe(
      '50 × Pain sandwich en geste commercial sur ORD-788',
    );
  });

  it('redit un refus près de l’article ou de la commande qu’il nomme', () => {
    const refused = (code: string, message: string) =>
      gestureRefusalPlaceOf({ kind: 'refused', code, message }, ARTICLES, [ORDER]);
    const limit =
      'La limite de prix permet au plus −35 % sur « Pain sandwich » (commande ORD-548).';
    expect(refused('delivery_notes.gesture.below_price_limit', limit)).toEqual({
      kind: 'line',
      sku: 'PAI-1',
      message: limit,
    });
    const engaged = 'ORD-788 ne peut pas être ramenée sur le bon de ORD-548 : elle est facturée.';
    expect(refused('delivery_notes.moved_gesture.engaged', engaged)).toEqual({
      kind: 'moved',
      orderId: 'ord_788',
      message: engaged,
    });
    expect(refused('delivery_notes.gesture.tax_included_order', 'Taxe comprise.')).toBeNull();
    expect(refused('delivery_notes.original_price_locked', limit)).toBeNull();
  });
});
