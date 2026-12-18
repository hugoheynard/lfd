import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { TextFields } from './text-fields';

describe('TextFields', () => {
  it('une langue se saisit sans toucher l’autre', () => {
    const fixture = TestBed.createComponent(TextFields);
    fixture.componentRef.setInput('label', 'Titre');
    fixture.componentRef.setInput('value', { fr: 'Soirée', en: 'Party' });
    const fields = fixture.componentInstance;
    fields.set('en', 'Night');
    expect(fields.value()).toEqual({ fr: 'Soirée', en: 'Night' });
    fields.set('fr', 'Nuit');
    expect(fields.value()).toEqual({ fr: 'Nuit', en: 'Night' });
  });
});
