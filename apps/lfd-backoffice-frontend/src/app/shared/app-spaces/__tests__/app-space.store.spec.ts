import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { AppSpaceStore } from '../app-space.store';

@Component({ standalone: true, template: '' })
class Blank {}

describe('AppSpaceStore', () => {
  const lfc = signal<string | null>('/');
  const finance = signal<string | null>('/finance');
  const analytics = signal<string | null>(null);
  let store: AppSpaceStore;
  let router: Router;

  beforeEach(() => {
    lfc.set('/');
    finance.set('/finance');
    analytics.set(null);
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Blank }])],
    });
    store = TestBed.inject(AppSpaceStore);
    router = TestBed.inject(Router);
    store.bindAccess({
      lfc: () => lfc(),
      finance: () => finance(),
      analytics: () => analytics(),
    });
  });

  it("déduit l'espace de l'adresse, à chaque navigation", async () => {
    await router.navigateByUrl('/finance/chorus-pro');
    expect(store.space()).toBe('finance');
    await router.navigateByUrl('/comptabilite/pointage');
    expect(store.space()).toBe('lfc');
    await router.navigateByUrl('/admin/roles');
    expect(store.space()).toBe('finance');
  });

  it('propose les deux espaces, avec leur atterrissage, quand les deux sont ouverts', () => {
    expect(store.openSpaces().map((space) => [space.key, space.entry])).toEqual([
      ['lfc', '/'],
      ['finance', '/finance'],
    ]);
    expect(store.canSwitch()).toBe(true);
  });

  it("ne propose pas Finance à qui n'en ouvre aucune entrée", () => {
    finance.set(null);
    expect(store.openSpaces().map((space) => space.key)).toEqual(['lfc']);
    expect(store.canSwitch()).toBe(false);
  });

  it("ouvre Analytics à qui en a l'entrée, et affiche son menu sur ses adresses", async () => {
    analytics.set('/analytics');
    expect(store.openSpaces().map((space) => space.key)).toEqual(['lfc', 'finance', 'analytics']);
    await router.navigateByUrl('/analytics/croissance');
    expect(store.space()).toBe('analytics');
  });

  it("mène Finance à l'Admin pour qui n'a que l'Admin", () => {
    finance.set('/admin');
    expect(store.openSpaces().find((space) => space.key === 'finance')?.entry).toBe('/admin');
  });

  it("garde le menu d'un espace ouvert sur une adresse d'un espace fermé", async () => {
    lfc.set(null);
    await router.navigateByUrl('/documentation');
    expect(store.urlSpace()).toBe('lfc');
    expect(store.space()).toBe('finance');
  });
});
