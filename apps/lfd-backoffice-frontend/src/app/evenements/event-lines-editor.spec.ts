import { EVENT_LINES_MAX, type EventLineView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { EventLinesEditor } from './event-lines-editor';

const PLATE: EventLineView = {
  id: 'l1',
  section: 'Plats',
  label: 'Gratin',
  sku: null,
  saleUnit: null,
  quantity: 3,
  unit: 'plat',
  note: null,
  incomplete: false,
  supplierId: null,
  supplierName: null,
};

function open(lines: readonly EventLineView[] = [PLATE]): EventLinesEditor {
  const editor = new EventLinesEditor();
  editor.reset(lines);
  return editor;
}

describe('EventLinesEditor', () => {
  it('une ligne ajoutée reprend la rubrique de celle qu’elle suit', () => {
    const editor = open();
    expect(editor.dirty()).toBe(false);
    editor.add('l1');
    expect(editor.lines()[1]).toMatchObject({ section: 'Plats', id: null });
    expect(editor.dirty()).toBe(true);
    expect(editor.blocked()).toEqual([2]);
    expect(editor.announcement()).toBe('Ligne 2 ajoutée.');
  });

  it('revenir à ce qui est enregistré n’est plus un changement', () => {
    const editor = open();
    editor.change('l1', { quantity: 4 });
    expect(editor.dirty()).toBe(true);
    editor.change('l1', { quantity: 3 });
    expect(editor.dirty()).toBe(false);
  });

  it('retirer rend la voisine, et retire la ligne de la sélection', () => {
    const editor = open([PLATE, { ...PLATE, id: 'l2' }]);
    editor.toggle('l1', true);
    expect(editor.remove('l1')).toBe('l2');
    expect(editor.selection().size).toBe(0);
    expect(editor.remove('l2')).toBeNull();
  });

  it('le texte que le champ réécrit lui-même ne détache pas le produit', () => {
    const editor = open([{ ...PLATE, sku: 'PAIN', saleUnit: 'piece', unit: null, label: 'Pain' }]);
    editor.type('l1', 'Pain');
    expect(editor.lines()[0]?.sku).toBe('PAIN');
    editor.type('l1', 'Pain noir');
    expect(editor.lines()[0]).toMatchObject({ sku: null, label: 'Pain noir' });
  });

  it('n’ajoute plus rien à une liste pleine', () => {
    const editor = open(
      Array.from({ length: EVENT_LINES_MAX }, (_, index) => ({ ...PLATE, id: String(index) })),
    );
    expect(editor.add()).toBeNull();
    expect(editor.lines()).toHaveLength(EVENT_LINES_MAX);
  });
});
