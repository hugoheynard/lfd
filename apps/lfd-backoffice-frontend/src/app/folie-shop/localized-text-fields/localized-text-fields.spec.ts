import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { LocalizedTextFields } from './localized-text-fields';

describe('LocalizedTextFields', () => {
  it('montre les trois langues, et ne change que celle qu’on saisit', async () => {
    const fixture = TestBed.createComponent(LocalizedTextFields);
    fixture.componentRef.setInput('label', 'Nom');
    fixture.componentRef.setInput('value', { fr: 'Noir', en: '', it: '' });
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Nom (français)');
    expect(root.textContent).toContain('Nom (anglais)');
    expect(root.textContent).toContain('Nom (italien)');

    fixture.componentInstance.set('en', 'Black');
    expect(fixture.componentInstance.value()).toEqual({ fr: 'Noir', en: 'Black', it: '' });
  });
});
