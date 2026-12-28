import { TestBed } from '@angular/core/testing';
import type { SeatingAllergiesView } from '@lfd/backoffice-contracts';
import { AllergiesForm } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { allergies, allergyOptions } from '../seating-fixtures';

async function render(held: SeatingAllergiesView = allergies()) {
  const fixture = TestBed.createComponent(AllergiesForm);
  fixture.componentRef.setInput('formId', 'f');
  fixture.componentRef.setInput('held', held);
  fixture.componentRef.setInput('options', allergyOptions());
  const submitted = vi.fn();
  fixture.componentInstance.submitted.subscribe(submitted);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, form: fixture.componentInstance, root, submitted };
}

describe('AllergiesForm', () => {
  it('s’ouvre sans réponse et sans accord, même pour une réponse déjà donnée', async () => {
    const { form, root, submitted } = await render(allergies({ answer: 'none' }));
    expect(root.querySelector<HTMLInputElement>('[data-consent] input')?.checked).toBe(false);
    expect(root.querySelector('[data-consent-text]')?.textContent).toContain('30 jours');
    form.submit();
    expect(submitted).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    expect((await render()).form.draft().answer).toBeNull();
  });

  it('une famille d’un seul élément du même nom ne se coche qu’une fois', async () => {
    const { fixture, form, root } = await render();
    const milk = { key: 'milk', label: 'Lait', entries: [{ code: 'AM', label: 'Lait' }] };
    fixture.componentRef.setInput('options', { ...allergyOptions(), categories: [milk] });
    form.set({ answer: 'declared' });
    await fixture.whenStable();
    expect(root.querySelector('[data-family="milk"]')).not.toBeNull();
    expect(root.querySelector('[data-entry]')).toBeNull();
  });

  it('une famille cochée retire ses éléments de la saisie', async () => {
    const { fixture, form, root, submitted } = await render();
    form.set({ answer: 'declared', consent: true });
    form.toggle({ kind: 'entry', key: 'hazelnut' }, true);
    await fixture.whenStable();
    expect(root.querySelector('[data-entry="hazelnut"]')).not.toBeNull();
    root.querySelector<HTMLInputElement>('[data-family="nuts"] input')?.click();
    await fixture.whenStable();
    expect(root.querySelector('[data-entry]')).toBeNull();
    form.submit();
    expect(submitted).toHaveBeenCalledExactlyOnceWith({
      answer: 'declared',
      choices: [{ kind: 'category', key: 'nuts' }],
      note: '',
      consentGiven: true,
      consentVersion: 'v1',
    });
  });
});
