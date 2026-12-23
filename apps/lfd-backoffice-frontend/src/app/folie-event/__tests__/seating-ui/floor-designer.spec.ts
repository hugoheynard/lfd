import { TestBed } from '@angular/core/testing';
import { FloorDesigner } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { click, layout } from '../seating-fixtures';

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
  it('propose le premier numéro libre', async () => {
    const { root, added } = await render();
    click(root, '[data-add]');
    expect(added).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ number: 2 }));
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
    expect(added).toHaveBeenCalledWith(expect.objectContaining({ number: 2, seats: 4 }));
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
});
