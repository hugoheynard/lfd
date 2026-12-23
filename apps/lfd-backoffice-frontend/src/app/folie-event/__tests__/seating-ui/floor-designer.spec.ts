import { TestBed } from '@angular/core/testing';
import { FloorDesigner } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { click, layout, pick, tableModel } from '../seating-fixtures';

async function render(editable = true) {
  const fixture = TestBed.createComponent(FloorDesigner);
  const { componentRef, componentInstance: designer } = fixture;
  componentRef.setInput('widthCm', 1000);
  componentRef.setInput('lengthCm', 800);
  componentRef.setInput('tables', [
    { ...layout(1), key: 'a' },
    { ...layout(3, { xCm: 260 }), key: 'b' },
  ]);
  componentRef.setInput('editable', editable);
  const added = vi.fn();
  const removed = vi.fn();
  designer.added.subscribe(added);
  designer.removed.subscribe(removed);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  return { fixture, designer, added, removed, root: fixture.nativeElement as HTMLElement };
}

describe('FloorDesigner', () => {
  it('propose la suite des numéros', async () => {
    const { root, added } = await render();
    click(root, '[data-add]');
    expect(added).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ number: 4 }));
  });

  it('prévient quand deux tables se chevauchent', async () => {
    const { root } = await render();
    expect(root.querySelector('[data-warning]')?.textContent).toContain(
      'Ces tables se chevauchent : 1 et 3.',
    );
  });

  it('duplique et retire la table choisie', async () => {
    const { fixture, designer, root, added, removed } = await render();
    designer.select('b');
    await fixture.whenStable();
    click(root, '[data-duplicate]');
    expect(added).toHaveBeenCalledWith(expect.objectContaining({ number: 4, seats: 4 }));
    designer.select('b');
    designer.remove();
    expect(removed).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('en lecture seule, aucun geste', async () => {
    const { fixture, designer, root, added } = await render(false);
    designer.select('a');
    await fixture.whenStable();
    expect(root.querySelector('[data-add], [data-remove], [data-duplicate], [data-apply]')).toBe(
      null,
    );
    designer.add('round');
    expect(added).not.toHaveBeenCalled();
  });

  it('un geste fini rend le focus au dessin', async () => {
    const { fixture, designer, root } = await render();
    designer.select('a');
    fixture.componentRef.setInput('busy', true);
    await fixture.whenStable();
    fixture.componentRef.setInput('busy', false);
    await fixture.whenStable();
    expect(document.activeElement).toBe(root.querySelector('[data-table="1"]'));
  });

  it('pose un modèle de la bibliothèque en un clic', async () => {
    const { fixture, root, added } = await render();
    expect(root.querySelector('[data-models]')).toBeNull();
    fixture.componentRef.setInput('models', [tableModel()]);
    await fixture.whenStable();
    expect(root.querySelector('[data-model]')?.textContent).toContain(
      'Banquet · 8 places · 0 sur 12',
    );
    click(root, '[data-model]');
    expect(added).toHaveBeenCalledWith(
      expect.objectContaining({ widthCm: 240, arrangement: 'facing', modelId: 'model_1' }),
    );
  });

  it('un clic sur une chaise la désactive, un second la rouvre ; il en reste une', async () => {
    const { fixture, designer, root } = await render();
    const changed = vi.fn();
    designer.changed.subscribe(changed);
    click(root, '[data-seat="1-2"]');
    expect(changed).toHaveBeenLastCalledWith({
      key: 'a',
      layout: expect.objectContaining({ closedSeats: [2] }),
    });
    fixture.componentRef.setInput('tables', [
      { ...layout(1, { closedSeats: [1, 2, 3] }), key: 'a' },
    ]);
    await fixture.whenStable();
    expect(pick(root, '[data-seat="1-2"]').querySelector('.cross')).not.toBeNull();
    expect(pick(root, '[data-table="1"]').getAttribute('aria-label')).toContain(
      'places désactivées : 1, 2, 3',
    );
    changed.mockClear();
    designer.toggleSeat({ key: 'a', seatNumber: 4 });
    expect(changed).not.toHaveBeenCalled();
    designer.toggleSeat({ key: 'a', seatNumber: 2 });
    expect(changed).toHaveBeenLastCalledWith({
      key: 'a',
      layout: expect.objectContaining({ closedSeats: [1, 3] }),
    });
  });
});
