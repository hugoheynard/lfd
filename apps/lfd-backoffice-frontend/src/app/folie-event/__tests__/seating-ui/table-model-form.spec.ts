import { TestBed } from '@angular/core/testing';
import { TableModelForm } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

async function render() {
  const fixture = TestBed.createComponent(TableModelForm);
  fixture.componentRef.setInput('formId', 'f');
  fixture.componentRef.setInput('editable', true);
  const submitted = vi.fn();
  fixture.componentInstance.submitted.subscribe(submitted);
  await fixture.whenStable();
  return {
    fixture,
    form: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    submitted,
  };
}

describe('TableModelForm', () => {
  it('l’aperçu suit la saisie, et tient pendant qu’un champ est vide', async () => {
    const { fixture, form, root } = await render();
    const chairs = (): number => root.querySelectorAll('lfd-table-preview .chair').length;
    const label = (): string | null | undefined =>
      root.querySelector('lfd-table-preview svg')?.getAttribute('aria-label');
    expect(chairs()).toBe(6);
    form.set({ seats: 10, width: 3 });
    await fixture.whenStable();
    expect(chairs()).toBe(10);
    expect(label()).toBe('Aperçu : table rectangulaire de 3 sur 0,8 mètre, 10 places face à face');
    form.set({ seats: null });
    await fixture.whenStable();
    expect(chairs()).toBe(10);
    form.set({ seats: 8, shape: 'round', width: 1.5 });
    await fixture.whenStable();
    expect(root.querySelector('lfd-table-preview circle.top')).not.toBeNull();
    expect(label()).toContain('8 places tout autour');
  });

  it('sans nom, rien ne part ; une ronde part avec son seul diamètre', async () => {
    const { form, submitted } = await render();
    form.submit();
    expect(submitted).not.toHaveBeenCalled();
    form.set({ name: ' Ronde ', shape: 'round', width: 1.5, seats: 8 });
    form.submit();
    expect(submitted).toHaveBeenCalledExactlyOnceWith({
      name: 'Ronde',
      stock: null,
      shape: 'round',
      widthCm: 150,
      lengthCm: 150,
      seats: 8,
      arrangement: 'around',
    });
  });
});
