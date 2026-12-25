import { describe, expect, it } from 'vitest';

import {
  draftOf,
  draftProblem,
  emptyDraft,
  switchType,
  termsOf,
  type PromotionDraft,
} from '../promotion-draft';
import { draftBrief, viewBrief } from '../promotion-brief';
import { promotionView } from '../promotion.testing';

/** La promotion « Livraison offerte » (`frais-et-livraison-offerte.md`). */
const TODAY = '2026-11-02';
const named = (): PromotionDraft => ({
  ...emptyDraft(TODAY, null),
  internalName: 'Fidèles',
  labelFr: 'Livraison offerte — client fidèle',
  effectValue: '20',
  minQuantity: '3',
  cumulative: true,
  rules: [{ target: 'category', targetId: 'c_choc', eligible: false }],
});
const onDelivery = (over: Partial<PromotionDraft> = {}): PromotionDraft => ({
  ...switchType(named(), {}, 'delivery_fee').draft,
  ...over,
});

/** `Intl` sépare les euros d'une espace insécable fine. */
const spaced = (text: string): string => text.replace(/\s/gu, ' ');

const view = promotionView({
  applicationPoint: 'delivery_fee',
  effect: { kind: 'free_delivery', value: 0 },
  fulfillment: { kind: 'delivery_fee', delivery: { zones: ['z_centre'] } },
  scope: { mode: 'all_except', rules: [] },
  conditions: [{ kind: 'min_basket', cents: 4990 }],
});

describe('la promotion « Livraison offerte »', () => {
  it('rejoint le genre sans effet à saisir, ni articles', () => {
    const draft = onDelivery();
    expect(draft).toMatchObject({ effectKind: 'free_delivery', effectValue: '0', rules: [] });
    expect(draftProblem(draft)).toBeNull();
  });

  it('envoie la forme que le serveur admet : ni portée, ni cumul, ni quantité', () => {
    const terms = termsOf(onDelivery({ minBasket: '50' }));
    expect(terms).toMatchObject({
      effect: { kind: 'free_delivery', value: 0 },
      fulfillment: { kind: 'delivery_fee', delivery: 'all' },
      scope: { mode: 'all_except', rules: [] },
      cumulative: false,
      ownFloor: null,
      tileText: null,
      conditions: [{ kind: 'min_basket', cents: 5000 }],
    });
  });

  it('sans panier minimum, la livraison est toujours offerte', () => {
    expect(termsOf(onDelivery()).conditions).toEqual([]);
  });

  it('envoie les zones choisies, triées', () => {
    const draft = onDelivery({ delivery: { on: false, all: false, ids: ['z_b', 'z_a'] } });
    expect(termsOf(draft).fulfillment).toEqual({
      kind: 'delivery_fee',
      delivery: { zones: ['z_a', 'z_b'] },
    });
    expect(draftProblem({ ...draft, delivery: { on: true, all: false, ids: [] } })).toContain(
      'au moins une zone',
    );
  });

  it('refuse un panier minimum illisible ou plus fin que le centime', () => {
    expect(draftProblem(onDelivery({ minBasket: 'cinquante' }))).toContain('panier minimum');
    expect(draftProblem(onDelivery({ minBasket: '49,999' }))).toContain('panier minimum');
    expect(draftProblem(onDelivery({ minBasket: '49,90' }))).toBeNull();
  });

  it('un aller-retour rend l’effet et les articles de la remise au panier', () => {
    const basket = switchType(named(), {}, 'basket');
    const away = switchType(basket.draft, basket.setAside, 'delivery_fee');
    const back = switchType(away.draft, away.setAside, 'basket');
    expect(back.draft).toMatchObject({ effectKind: 'percent_off', effectValue: '20' });
    expect(back.draft.rules).toEqual(named().rules);
  });

  it('se relit entière, panier minimum compris', () => {
    expect(draftOf(view)).toMatchObject({
      fulfillmentKind: 'delivery_fee',
      delivery: { on: true, all: false, ids: ['z_centre'] },
      minBasket: '49,9',
      effectKind: 'free_delivery',
    });
    expect(termsOf(draftOf(view)).conditions).toEqual([{ kind: 'min_basket', cents: 4990 }]);
  });

  it('se lit en bref : la remise, les zones et le panier minimum', () => {
    const zones = new Map([['z_centre', 'Centre']]);
    const brief = viewBrief(view, { pickups: new Map(), zones, companies: new Map() });
    expect(brief.value).toBe('Livraison offerte');
    expect(brief.rows.map((row) => row.label)).toEqual(['Pour qui', 'Où', 'Quand', 'Condition']);
    expect(brief.rows.map((row) => spaced(row.text))).toEqual(
      expect.arrayContaining(['Dans la zone Centre', 'Dès 49,90 € HT']),
    );
  });

  it('sans panier minimum, le bref le dit pendant la saisie', () => {
    const none = new Map<string, string>();
    const names = { targets: none, pickups: none, zones: none, companies: none };
    expect(draftBrief(onDelivery(), names).rows).toContainEqual({
      label: 'Condition',
      text: 'Quel que soit le panier',
    });
  });
});
