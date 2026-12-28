import type { EventArticleView, EventLineView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  assignSupplier,
  copyOfLine,
  draftsOf,
  emptyLine,
  insertAfter,
  lineIssues,
  linesPayloadOf,
  moveLine,
  sameLines,
  sectionsOf,
  summaryOf,
  withArticle,
  withFreeLabel,
  type EventLineDraft,
  type SupplierFacts,
} from './event-line-draft';

const LFC: SupplierFacts = { id: 'lfc', name: 'LFC', kind: 'workshop', archivedAt: null };
const CUISINE: SupplierFacts = {
  id: 'cuisine',
  name: 'Cuisine',
  kind: 'external',
  archivedAt: null,
};
const SUPPLIERS = [LFC, CUISINE];
const BREAD: EventArticleView = { sku: 'PAIN', name: 'Pain de campagne', saleUnit: 'piece' };
const SALMON: EventArticleView = { sku: 'SAUMON', name: 'Saumon', saleUnit: 'weight' };

function line(key: string, change: Partial<EventLineDraft> = {}): EventLineDraft {
  return { ...emptyLine(key), label: key, quantity: 2, ...change };
}
const keysOf = (lines: readonly EventLineDraft[]): string[] => lines.map(({ key }) => key);

describe('les lignes d’une commande d’événement, en saisie', () => {
  it('se relisent et repartent à l’identique', () => {
    const view: EventLineView = {
      id: 'l1',
      section: null,
      label: 'Saumon',
      sku: 'SAUMON',
      saleUnit: 'weight',
      quantity: 1250,
      unit: null,
      note: 'tranché',
      incomplete: true,
      supplierId: 'lfc',
      supplierName: 'LFC',
    };
    const { saleUnit: _unit, supplierName: _name, ...payload } = view;
    expect(linesPayloadOf(draftsOf([view]), SUPPLIERS)).toEqual([payload]);
  });

  it('nettoie les textes, et envoie `null` pour ce qui est vide', () => {
    const [sent] =
      linesPayloadOf([line('a', { label: ' Boules ', unit: ' ', note: ' ' })], []) ?? [];
    expect(sent).toMatchObject({
      id: null,
      label: 'Boules',
      unit: null,
      note: null,
      section: null,
    });
  });

  it('s’insèrent sous une ligne, se copient sans identifiant et se déplacent sans sortir', () => {
    const lines = [line('a', { id: 'l1' }), line('b')];
    expect(keysOf(insertAfter(lines, 'a', line('c')))).toEqual(['a', 'c', 'b']);
    expect(keysOf(insertAfter(lines, null, line('c')))).toEqual(['a', 'b', 'c']);
    expect(copyOfLine(line('a', { id: 'l1' }), 'z')).toMatchObject({ key: 'z', id: null });
    expect(keysOf(moveLine(lines, 'b', -1))).toEqual(['b', 'a']);
    expect(moveLine(lines, 'a', -1)).toBe(lines);
    expect(moveLine(lines, 'b', 1)).toBe(lines);
  });

  it('un produit du catalogue pose son nom, son unité et l’atelier', () => {
    expect(withArticle(line('a', { supplierId: 'cuisine' }), BREAD, 'lfc')).toMatchObject({
      label: 'Pain de campagne',
      sku: 'PAIN',
      saleUnit: 'piece',
      quantity: 2,
      supplierId: 'lfc',
    });
  });

  it('des pièces ne deviennent jamais des grammes, ni l’inverse', () => {
    const salmon = withArticle(line('a'), SALMON, 'lfc');
    expect(salmon.quantity).toBeNull();
    const weighed = { ...salmon, quantity: 1250 };
    const free = withFreeLabel(weighed, 'Saumon fumé');
    expect(free).toMatchObject({ sku: null, saleUnit: null, unit: 'g', quantity: 1250 });
    expect(withArticle(free, SALMON, 'lfc').quantity).toBe(1250);
    expect(withArticle(free, BREAD, 'lfc').quantity).toBeNull();
  });

  it('le geste groupé laisse les produits du catalogue à l’atelier', () => {
    const lines = [line('a'), withArticle(line('b'), BREAD, 'lfc'), line('c')];
    const result = assignSupplier(lines, new Set(['a', 'b']), 'cuisine', SUPPLIERS);
    expect(result.lines.map(({ supplierId }) => supplierId)).toEqual(['cuisine', 'lfc', null]);
    expect(result).toMatchObject({ assigned: 1, kept: 1 });
    const back = assignSupplier(lines, new Set(['a', 'b']), 'lfc', SUPPLIERS);
    expect(back).toMatchObject({ assigned: 2, kept: 0 });
  });

  it('nomme ce qui empêche d’enregistrer', () => {
    expect(lineIssues(emptyLine('a'), SUPPLIERS)).toHaveLength(2);
    for (const quantity of [0, -1, 1.5]) {
      expect(lineIssues(line('a', { quantity }), SUPPLIERS)).toHaveLength(1);
    }
    const misplaced = { ...withArticle(line('a'), BREAD, 'lfc'), supplierId: 'cuisine' };
    expect(lineIssues(misplaced, SUPPLIERS)).toEqual(['l’atelier comme fournisseur']);
    expect(linesPayloadOf([line('b'), misplaced], SUPPLIERS)).toBeNull();
  });

  it('l’ordre compte dans la comparaison, un espace de trop non', () => {
    const lines = [line('a'), line('b')];
    expect(sameLines(lines, [line('a', { label: 'a ' }), line('b')])).toBe(true);
    expect(sameLines(lines, moveLine(lines, 'a', 1))).toBe(false);
  });

  it('se résument par fournisseur, sans fournisseur en dernier', () => {
    const lines = [line('a'), line('b', { supplierId: 'lfc', incomplete: true }), line('c')];
    expect(summaryOf(lines)).toEqual([
      { supplierId: 'lfc', count: 1, incomplete: 1 },
      { supplierId: null, count: 2, incomplete: 0 },
    ]);
  });

  it('se regroupent par rubrique', () => {
    const lines = [line('a', { section: 'Plats' }), line('b'), line('c', { section: 'Plats ' })];
    expect(sectionsOf(lines)).toEqual([
      { name: 'Plats', keys: ['a', 'c'] },
      { name: '', keys: ['b'] },
    ]);
  });
});
