import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { PhonePreferences } from './phone-preferences';

function reopened(): PhonePreferences {
  TestBed.resetTestingModule();
  const preferences = TestBed.inject(PhonePreferences);
  TestBed.tick();
  return preferences;
}

beforeEach(() => localStorage.clear());

describe('les préférences du téléphone', () => {
  it('par défaut : le français, et le thème du téléphone', () => {
    const preferences = reopened();
    expect(preferences.language()).toBe('fr');
    expect(preferences.theme()).toBe('auto');
  });

  it('garde la langue et le thème d’une ouverture à l’autre, et les pose sur la page', () => {
    const preferences = reopened();
    preferences.speak('en');
    preferences.show('light');
    reopened();
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dataset['theme']).toBe('lumen');
    TestBed.inject(PhonePreferences).show('dark');
    TestBed.tick();
    expect(document.documentElement.dataset['theme']).toBeUndefined();
  });

  it('un choix inconnu vaut « rien choisi »', () => {
    localStorage.setItem('folie-event-door.language', 'xx');
    localStorage.setItem('folie-event-door.theme', 'rose');
    const preferences = reopened();
    expect(preferences.language()).toBe('fr');
    expect(preferences.theme()).toBe('auto');
  });
});
