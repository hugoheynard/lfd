import { formatMillicents } from '@lfd/b2b-ui/order';
import { SUBSTITUTION_CEILING_LABEL } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import {
  CORRECTION_ACT,
  ORIGIN_PLACED_AT,
  SUBSTITUTION_ACT,
  SUPPLEMENT_ACT,
} from '../../comptabilite/__tests__/adjustment-proposal-fixture';
import {
  billableChange,
  ceilingSentence,
  DELIVERED_CORRECTION_REASON_OPTIONS,
  DELIVERED_SUPPLEMENT_REASON_OPTIONS,
  deliveredActDetails,
  deliveredFieldHint,
  pricedAsOfSentence,
  quantityFieldLabel,
  receivedOnSentence,
  replayedDiscountSentence,
  SUBSTITUTION_REASON_OPTIONS,
  unitPriceLabel,
  vatLabel,
} from './delivered-adjustment-wording';
import { euros } from '../../comptabilite/invoice-dossier-format';

/**
 * Les mots des trois rattrapages du livré : chaque motif se propose, le prix
 * se dit au jour de la passation de l'origine, le complément au jour de
 * l'origine et sans port, une quantité au poids en grammes, et l'acte d'une
 * proposition article par article. Des instants seulement affichés : aucun
 * n'est comparé à l'horloge.
 */
describe('delivered-adjustment-wording', () => {
  it('propose les motifs de chaque geste, dans l’ordre du contrat', () => {
    expect(DELIVERED_CORRECTION_REASON_OPTIONS.map((option) => option.label)).toEqual([
      'Manque non déclaré au départ',
      'Autre',
    ]);
    expect(DELIVERED_SUPPLEMENT_REASON_OPTIONS.map((option) => option.value)).toEqual([
      'surplus_not_declared',
      'other',
    ]);
    expect(SUBSTITUTION_REASON_OPTIONS.map((option) => option.label)).toEqual([
      'Article remplacé non saisi',
      'Autre',
    ]);
  });

  it('dit une quantité au poids en grammes, et ce qui borne la saisie', () => {
    expect(quantityFieldLabel('Croissant', 'piece')).toBe('Croissant');
    expect(quantityFieldLabel('Saumon fumé', 'weight')).toBe('Saumon fumé, en grammes');
    expect(deliveredFieldHint(5, 4, 'piece')).toBe('Commandé : 5 — sur le bon remis : 4');
    expect(deliveredFieldHint(5, 4, 'piece', 3)).toBe(
      'Commandé : 5 dont 3 offerts — sur le bon remis : 4',
    );
    expect(deliveredFieldHint(500, 250, 'weight')).toContain('250 g');
  });

  it('dit le prix au jour de la passation, et le jour de l’origine', () => {
    expect(pricedAsOfSentence(ORIGIN_PLACED_AT)).toBe(
      'Au prix du 10 novembre 2026, jour où la commande d’origine a été passée.',
    );
    expect(receivedOnSentence('2026-12-01')).toBe(
      'Remis le 1er décembre 2026, comme la commande d’origine.',
    );
  });

  it('dit le prix d’aujourd’hui comme tel, quand aucun tarif n’existait au jour de l’origine', () => {
    expect(pricedAsOfSentence('2026-11-30T15:00:00.000Z', true)).toBe(
      'Au prix d’aujourd’hui (30 novembre 2026) : aucun tarif n’existait au jour de la commande d’origine.',
    );
  });

  it('dit le prix unitaire hors taxe, au kilo pour un article au poids, et le taux', () => {
    expect(unitPriceLabel(125_000, 'piece')).toBe(`${formatMillicents(125_000)} HT`);
    expect(unitPriceLabel(2_400_000, 'weight')).toBe(`${formatMillicents(2_400_000)} HT le kg`);
    expect(vatLabel(5.5)).toBe('5,5 %');
  });

  it('ne dit une remise que si elle existe', () => {
    expect(replayedDiscountSentence(0)).toBeNull();
    expect(replayedDiscountSentence(120)).toBe(`Remises du client rejouées : −${euros(120)} HT.`);
    expect(ceilingSentence(0)).toBeNull();
    expect(ceilingSentence(60)).toBe(`${SUBSTITUTION_CEILING_LABEL} : −${euros(60)} HT.`);
    expect(billableChange(4_250, 2_550)).toBe(`${euros(4_250)} → ${euros(2_550)}`);
  });

  it('dit l’acte d’une proposition, article par article', () => {
    expect(deliveredActDetails(CORRECTION_ACT)).toEqual([
      { label: 'Vraiment parti', lines: ['VIE-001-1 — 3', 'PAI-002-1 — 2'] },
    ]);
    const supplement = deliveredActDetails(SUPPLEMENT_ACT);
    expect(supplement[0]?.label).toBe('Livré en plus');
    expect(supplement[0]?.lines[0]).toBe('VIE-001-1 — 2');
    expect(supplement[0]?.lines[1]).toContain('SAU-001-1 — 250');
    expect(deliveredActDetails(SUBSTITUTION_ACT)).toEqual([
      { label: 'Remplacement', lines: ['BAG-001-1 — 2, remplacé par PAI-002-1 — 2'] },
      { label: 'Prix', lines: ['Au prix de l’article d’origine'] },
      { label: 'Plafond', lines: [`${SUBSTITUTION_CEILING_LABEL} : −${euros(60)} HT.`] },
    ]);
    expect(
      deliveredActDetails({
        ...SUBSTITUTION_ACT,
        seen: { ...SUBSTITUTION_ACT.seen, ceilingCents: 0, pricing: 'legacy_ceiling' },
      }),
    ).toHaveLength(1);
  });
});
