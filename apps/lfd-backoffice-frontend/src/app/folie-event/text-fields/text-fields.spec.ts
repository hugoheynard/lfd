import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { TextDraft } from '../data/text-draft';
import { TextFields } from './text-fields';

async function render(value: TextDraft, required = false) {
  const fixture = TestBed.createComponent(TextFields);
  fixture.componentRef.setInput('label', 'Titre');
  fixture.componentRef.setInput('required', required);
  fixture.componentRef.setInput('value', value);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const choose = async (label: string) => {
    [...root.querySelectorAll('button')]
      .find((button) => button.textContent?.trim().startsWith(label))
      ?.click();
    await fixture.whenStable();
  };
  return { fixture, root, choose, field: () => root.querySelector('input') };
}

describe('TextFields', () => {
  it('montre une langue à la fois, et n’écrit que dans celle-là', async () => {
    const { fixture, root, choose, field } = await render({ fr: 'Fondance', en: 'Fondue night' });
    expect(root.querySelectorAll('input')).toHaveLength(1);
    expect(field()?.value).toBe('Fondance');
    await choose('EN');
    expect(field()?.value).toBe('Fondue night');
    expect(root.textContent).toContain('Titre (anglais)');
    fixture.componentInstance.set('Cheese night');
    expect(fixture.componentInstance.value()).toEqual({ fr: 'Fondance', en: 'Cheese night' });
  });

  it('signale la langue qui manque, et se tait quand il n’y a rien à traduire', async () => {
    expect((await render({ fr: 'Fondance', en: ' ' })).root.textContent).toContain(
      'L’anglais manque',
    );
    expect((await render({ fr: '', en: 'Fondue' })).root.textContent).toContain(
      'Le français manque',
    );
    expect((await render({ fr: '', en: '' }, true)).root.textContent).toContain(
      'Le français manque',
    );
    expect((await render({ fr: '', en: '' })).root.textContent).not.toContain('manque');
    expect((await render({ fr: 'a', en: 'b' })).root.textContent).not.toContain('manque');
  });
});
