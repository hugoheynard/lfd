import { TestBed } from '@angular/core/testing';
import { TableForm } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { layout } from '../seating-fixtures';

async function render(live: boolean) {
  const fixture = TestBed.createComponent(TableForm);
  fixture.componentRef.setInput('table', layout(1, { shape: 'rectangle', lengthCm: 80 }));
  fixture.componentRef.setInput('taken', new Set([2]));
  fixture.componentRef.setInput('live', live);
  fixture.componentRef.setInput('editable', true);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  return {
    fixture,
    form: fixture.componentInstance,
    changed,
    root: fixture.nativeElement as HTMLElement,
  };
}

describe('TableForm', () => {
  it('lit des mètres et rend des centimètres', async () => {
    const { form, changed } = await render(false);
    form.set({ width: 1.85, rotationDeg: 45 });
    expect(changed).not.toHaveBeenCalled();
    form.apply();
    expect(changed).toHaveBeenCalledExactlyOnceWith(
      layout(1, { shape: 'rectangle', widthCm: 185, lengthCm: 80, rotationDeg: 45 }),
    );
  });

  it('une table ronde n’a qu’un diamètre, et pas d’angle', async () => {
    const { form, changed } = await render(false);
    form.set({ rotationDeg: 45, shape: 'round' });
    form.apply();
    expect(changed).toHaveBeenCalledWith(layout(1));
  });

  it('dit ce que quitter perdrait, même un champ vide ; rien une fois revenu en arrière', async () => {
    const { form } = await render(false);
    expect(form.unsaved()).toBeNull();
    form.set({ seats: null });
    expect(form.unsaved()).toEqual(expect.objectContaining({ seats: null }));
    form.set({ seats: 4 });
    expect(form.unsaved()).toBeNull();
  });

  it('déplacer la table garde la saisie en cours ; l’enregistrer la solde', async () => {
    const { fixture, form } = await render(false);
    const moved = { shape: 'rectangle', lengthCm: 80, xCm: 400 } as const;
    form.set({ seats: 6 });
    fixture.componentRef.setInput('table', layout(1, moved));
    expect(form.draft().seats).toBe(6);
    expect(form.unsaved()).not.toBeNull();
    fixture.componentRef.setInput('table', layout(1, { ...moved, seats: 6 }));
    expect(form.unsaved()).toBeNull();
  });

  it('refuse un numéro déjà pris, et le dit', async () => {
    const { fixture, form, root, changed } = await render(true);
    form.set({ number: 2 });
    await fixture.whenStable();
    expect(root.querySelector('[data-number-taken]')).not.toBeNull();
    expect(changed).not.toHaveBeenCalled();
  });

  it('en direct, chaque saisie valide remonte ; un champ vide attend', async () => {
    const { form, changed } = await render(true);
    form.set({ seats: null });
    expect(changed).not.toHaveBeenCalled();
    form.set({ seats: 10 });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('découpe la table ; changer les places repartage les parties', async () => {
    const { fixture, form, root, changed } = await render(false);
    form.set({ seats: 8, arrangement: 'facing', parts: [2, 6] });
    await fixture.whenStable();
    expect(root.querySelector('[data-space]')?.textContent).toContain('cm de table par convive');
    form.apply();
    expect(changed).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sections: [
          [1, 8],
          [2, 3, 4, 5, 6, 7],
        ],
      }),
    );
    form.set({ seats: 9 });
    expect(form.draft().parts).toEqual([5, 4]);
    form.set({ parts: [9, 0] });
    await fixture.whenStable();
    expect(root.querySelector('[data-overfull]')).not.toBeNull();
    expect(form.canApply()).toBe(false);
  });
});
