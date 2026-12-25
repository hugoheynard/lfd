import type { PromotionAudienceTargetView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  draftBrief,
  namesCompanies,
  viewBrief,
  type BriefNames,
  type PromotionBrief,
} from '../promotion-brief';
import { emptyDraft, type PromotionDraft } from '../promotion-draft';
import { promotionView } from '../promotion.testing';

const draft = (over: Partial<PromotionDraft> = {}): PromotionDraft => ({
  ...emptyDraft('2026-11-01', null),
  effectValue: '20',
  ...over,
});
const NAMES: BriefNames = {
  targets: new Map([
    ['c_choc', 'Chocolaterie'],
    ['c_pains', 'Pains'],
  ]),
  pickups: new Map([
    ['pk_coeur', 'Cœur de station'],
    ['pk_adroit', "L'adroit"],
  ]),
  zones: new Map([
    ['z_centre', 'Centre'],
    ['z_nord', 'Nord'],
  ]),
  companies: new Map([
    ['co_1', 'Hôtel Alpes'],
    ['co_2', 'Refuge'],
  ]),
};
const answer = (brief: PromotionBrief, label: string) =>
  brief.rows.find((row) => row.label === label)?.text;
const read = (over: Partial<PromotionDraft>, label: string) =>
  answer(draftBrief(draft(over), NAMES), label);
const company = (companyId: string, withSites = false): PromotionAudienceTargetView => ({
  kind: withSites ? 'company_and_sites' : 'company',
  companyId,
});

describe('draftBrief', () => {
  it('répond à chaque question, dans l’ordre où on se la pose', () => {
    const brief = draftBrief(
      draft({
        audiences: [
          { kind: 'pros', companyId: null },
          { kind: 'individuals_registered', companyId: null },
        ],
        rules: [{ target: 'category', targetId: 'c_choc', eligible: false }],
        fulfillmentKind: 'basket',
        delivery: { on: true, all: true, ids: [] },
        minQuantity: '3',
        cumulative: true,
      }),
      NAMES,
    );
    expect(brief).toEqual({
      value: '−20 %',
      cumulative: true,
      rows: [
        { label: 'Pour qui', text: 'Les pros et les particuliers inscrits' },
        { label: 'Sur quoi', text: 'Tout sauf Chocolaterie' },
        { label: 'Où', text: 'En livraison' },
        { label: 'Quand', text: 'Dès le 1 novembre 2026, sans fin' },
        { label: 'Condition', text: 'Dès 3 par article' },
      ],
    });
  });

  it('dit « à préciser » plutôt que d’inventer une valeur ou un public', () => {
    const brief = draftBrief(draft({ effectValue: '', audiences: [] }), NAMES);
    expect(brief.value).toBe('À préciser');
    expect(answer(brief, 'Pour qui')).toBe('Un public à choisir');
  });

  it('au prix affiché, l’acheminement ne se dit pas : il ne change rien', () => {
    expect(read({}, 'Où')).toBeUndefined();
  });

  it('nomme les points et les zones, et dit ce qui reste à choisir', () => {
    const basket = (over: Partial<PromotionDraft>) =>
      read({ fulfillmentKind: 'basket', ...over }, 'Où');
    expect(
      basket({
        pickup: { on: true, all: false, ids: ['pk_coeur', 'pk_adroit'] },
        delivery: { on: true, all: false, ids: ['z_centre'] },
      }),
    ).toBe("Au retrait à Cœur de station et L'adroit et en livraison dans la zone Centre");
    expect(basket({})).toBe('À un acheminement à choisir');
  });

  it('dit la fin par le dernier jour couvert, la veille de la borne', () => {
    expect(read({ validTo: '2026-12-01' }, 'Quand')).toBe('Du 1 novembre 2026 au 30 novembre 2026');
  });

  describe('sur quoi', () => {
    const variants = (ids: readonly string[], eligible: boolean) =>
      ids.map((targetId) => ({ target: 'variant' as const, targetId, eligible }));

    it('compte les articles nommés, trois au plus', () => {
      expect(
        read({ scopeMode: 'only', rules: variants(['a', 'b', 'c', 'd'], true) }, 'Sur quoi'),
      ).toBe('4 articles : a, b, c et 1 autre');
      expect(read({ scopeMode: 'only', rules: variants(['a'], true) }, 'Sur quoi')).toBe('A');
    });

    it('ne compte pas des familles comme des articles', () => {
      const rules = ['c_pains', 'c_choc'].map((targetId) => ({
        target: 'category' as const,
        targetId,
        eligible: true,
      }));
      expect(read({ scopeMode: 'only', rules }, 'Sur quoi')).toBe('Pains et Chocolaterie');
    });

    it('n’oublie pas un article remis dans une famille exclue', () => {
      const rules = [
        { target: 'category' as const, targetId: 'c_choc', eligible: false },
        ...variants(['Noir 70 %'], true),
      ];
      expect(read({ rules }, 'Sur quoi')).toBe('Tout sauf Chocolaterie, mais avec Noir 70 %');
    });

    it('dit tout le catalogue, et une sélection vide', () => {
      expect(read({}, 'Sur quoi')).toBe('Tout le catalogue');
      expect(read({ scopeMode: 'only' }, 'Sur quoi')).toBe('Une sélection encore vide');
    });
  });

  /** Régression : la liste montrait vingt-quatre identifiants de sociétés à la suite. */
  describe('les sociétés, jamais par leur identifiant', () => {
    it('nommées jusqu’à trois, quand on connaît leur nom', () => {
      expect(read({ audiences: [company('co_1'), company('co_2', true)] }, 'Pour qui')).toBe(
        'Hôtel Alpes et Refuge et ses sites',
      );
    });

    it('comptées quand un nom manque, ou au-delà de trois', () => {
      expect(read({ audiences: [company('co_x')] }, 'Pour qui')).toBe('1 société');
      expect(read({ audiences: [company('co_x', true)] }, 'Pour qui')).toBe(
        '1 société et ses sites',
      );
      const four = [company('co_1'), company('co_2'), company('co_3', true), company('co_4', true)];
      expect(read({ audiences: four }, 'Pour qui')).toBe('4 sociétés, dont 2 avec leurs sites');
    });

    it('leurs noms ne se lisent que s’ils servent', () => {
      expect(namesCompanies([{ kind: 'pros', companyId: null }])).toBe(false);
      expect(namesCompanies([company('co_1')])).toBe(true);
      expect(namesCompanies(['a', 'b', 'c', 'd'].map((id) => company(id)))).toBe(false);
    });
  });
});

describe('viewBrief', () => {
  it('nomme les articles par ce que la promotion porte, sans le catalogue', () => {
    expect(viewBrief(promotionView(), NAMES)).toMatchObject({
      value: '−20 %',
      cumulative: false,
      rows: [
        { label: 'Pour qui', text: 'Tout le monde' },
        { label: 'Sur quoi', text: 'Croissant' },
        { label: 'Quand' },
      ],
    });
  });
});
