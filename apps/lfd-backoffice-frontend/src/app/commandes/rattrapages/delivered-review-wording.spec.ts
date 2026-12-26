import { describe, expect, it } from 'vitest';

import {
  changeLabel,
  DELIVERED_REVIEW_REASON_GROUPED_OPTIONS,
  effectLabel,
  hiddenLinesSentence,
  ledgerEntryLabel,
  unitPriceShort,
  matchParts,
  normalized,
  pluralName,
  quantityOf,
  replacedCount,
} from './delivered-review-wording';

/** Les libellés de TEXTES.md, pluriels compris, et le signe typographique des montants. */
describe('les mots de « Revoir le bon remis »', () => {
  it('pluralise le premier mot', () => {
    expect(pluralName('Pain au chocolat')).toBe('pains au chocolat');
    expect(quantityOf(1, 'Croissant')).toBe('1 croissant');
    expect(quantityOf(25, 'Baguette tradition')).toBe('25 baguettes tradition');
    expect(replacedCount(1)).toBe('1 remplacé');
    expect(replacedCount(10)).toBe('10 remplacés');
    expect(hiddenLinesSentence(1)).toBe('1 ligne sans changement masquée');
    expect(hiddenLinesSentence(5)).toBe('5 lignes sans changement masquées');
  });

  it('un montant signé prend le moins typographique ; nul, un tiret', () => {
    expect(effectLabel(-136)).toMatch(/^−1,36\s€$/u);
    expect(effectLabel(0)).toBe('—');
  });

  it('la synthèse dit chaque changement dans les mots de la maquette', () => {
    expect(
      changeLabel({
        kind: 'quantity',
        sku: 'CRO',
        productName: 'Croissant',
        quantityBefore: 35,
        quantityAfter: 31,
        amountCents: -136,
      }),
    ).toBe('Croissant · 31 au lieu de 35');
    expect(
      changeLabel({
        kind: 'replacement',
        sku: 'PAC',
        productName: 'Croissant',
        replacedQuantity: 9,
        orderedQuantity: 12,
        deliveredQuantity: 0,
        missingQuantity: 12,
        unreplacedQuantity: 3,
        originalKept: false,
        replacementSku: 'BAG',
        replacementName: 'Baguette artisane',
        replacementQuantity: 14,
        amountCents: 2_245,
      }),
    ).toBe('Croissant · 0 au lieu de 12, 9 remplacés par 14 baguettes artisane, 3 non livrés');
    expect(
      changeLabel({
        kind: 'customer_discount',
        label: 'Remise du client, recalculée sur le nouveau montant',
        amountCents: 37,
      }),
    ).toBe('Remise du client, recalculée sur le nouveau montant');
    expect(
      changeLabel({
        kind: 'extra',
        sku: 'CHA',
        productName: 'Chausson aux pommes',
        quantity: 2,
        amountCents: 190,
      }),
    ).toBe('En plus · 2 chaussons aux pommes');
  });

  it('un prix unitaire garde toute sa précision, au millicentime', () => {
    expect(unitPriceShort(170_616)).toMatch(/^1,70616\s€$/u);
  });

  it('le détail chiffré dit les originaux non facturés et les remplaçants au prix choisi', () => {
    const original = { productName: 'Pain au chocolat', saleUnit: 'piece' as const };
    expect(
      ledgerEntryLabel({ kind: 'not_invoiced', quantity: 10, amountCents: -380 }, original),
    ).toBe('10 pains au chocolat non facturés');
    expect(
      ledgerEntryLabel(
        {
          kind: 'replacement',
          sku: 'BAG',
          productName: 'Baguette tradition',
          saleUnit: 'piece',
          quantity: 25,
          unitPriceMillicents: 105_000,
          originalKept: false,
          pricing: 'as_ordered',
          amountCents: 380,
        },
        original,
      ),
    ).toBe('25 baguettes tradition, au prix des pains au chocolat');
  });

  it('un remplaçant en partie offert dit ce qui se paie, et tout offert, aucun prix', () => {
    const original = { productName: 'Cidre brut', saleUnit: 'piece' as const };
    const entry = {
      kind: 'replacement',
      sku: 'JUS',
      productName: 'Jus de pomme',
      saleUnit: 'piece',
      quantity: 3,
      unitPriceMillicents: 400_000,
      originalKept: false,
      pricing: 'replacement',
      amountCents: 400,
    } as const;
    expect(ledgerEntryLabel(entry, original, { paid: 1, offered: 2 })).toMatch(
      /^3 jus de pomme \(1 payé, 2 offerts\) à 4,00\s€$/u,
    );
    expect(
      ledgerEntryLabel(
        { ...entry, quantity: 2, unitPriceMillicents: 0, amountCents: 0 },
        original,
        { paid: 0, offered: 2 },
      ),
    ).toBe('2 jus de pomme (2 offerts)');
    expect(
      changeLabel(
        {
          kind: 'replacement',
          sku: 'CID',
          productName: 'Cidre brut',
          replacedQuantity: 3,
          orderedQuantity: 3,
          deliveredQuantity: 0,
          missingQuantity: 3,
          unreplacedQuantity: 0,
          originalKept: false,
          replacementSku: 'JUS',
          replacementName: 'Jus de pomme',
          replacementQuantity: 3,
          amountCents: -400,
        },
        new Map([['JUS', { paid: 1, offered: 2 }]]),
      ),
    ).toBe('Cidre brut · 0 au lieu de 3, 3 remplacés par 3 jus de pomme (1 payé, 2 offerts)');
  });

  it('les motifs se rangent en cinq groupes', () => {
    expect(DELIVERED_REVIEW_REASON_GROUPED_OPTIONS.map((group) => group.label)).toEqual([
      'Qualité',
      'Production',
      'Préparation',
      'Saisie',
      'Autre',
    ]);
  });

  it('la recherche ignore casse et accents, et isole la partie trouvée', () => {
    expect(normalized('Pain aux Céréales')).toBe('pain aux cereales');
    expect(matchParts('Pain aux céréales', 'CERE')).toEqual({
      pre: 'Pain aux ',
      mid: 'céré',
      post: 'ales',
    });
  });
});
