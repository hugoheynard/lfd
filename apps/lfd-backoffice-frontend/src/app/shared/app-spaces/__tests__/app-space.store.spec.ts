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
  const media = signal<string | null>(null);
  const ops = signal<string | null>(null);
  const admin = signal<string | null>(null);
  let store: AppSpaceStore;
  let router: Router;

  beforeEach(() => {
    lfc.set('/');
    finance.set('/finance');
    analytics.set(null);
    media.set(null);
    ops.set(null);
    admin.set(null);
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Blank }])],
    });
    store = TestBed.inject(AppSpaceStore);
    router = TestBed.inject(Router);
    store.bindAccess({
      lfc: () => lfc(),
      finance: () => finance(),
      analytics: () => analytics(),
      // Fermée ici : ces cas ne parlent pas de la Folie Shop.
      'folie-shop': () => null,
      'folie-event': () => null,
      media: () => media(),
      ops: () => ops(),
      admin: () => admin(),
    });
  });

  it("déduit l'espace de l'adresse, à chaque navigation", async () => {
    await router.navigateByUrl('/finance/chorus-pro');
    expect(store.space()).toBe('finance');
    await router.navigateByUrl('/comptabilite/pointage');
    expect(store.space()).toBe('lfc');
    admin.set('/admin');
    await router.navigateByUrl('/admin/roles');
    expect(store.space()).toBe('admin');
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

  it("n'ouvre que l'Admin à qui n'a que l'Admin", () => {
    lfc.set(null);
    finance.set(null);
    admin.set('/admin');
    expect(store.openSpaces().map((space) => [space.key, space.entry])).toEqual([
      ['admin', '/admin'],
    ]);
  });

  it("garde le menu d'un espace ouvert sur une adresse d'un espace fermé", async () => {
    lfc.set(null);
    await router.navigateByUrl('/documentation');
    expect(store.urlSpace()).toBe('lfc');
    expect(store.space()).toBe('finance');
  });

  it('ouvre la Médiathèque et Ops à qui en a l’entrée, chacune avec son menu', async () => {
    media.set('/mediatheque');
    ops.set('/sante');
    expect(store.openSpaces().map((space) => [space.key, space.entry])).toEqual([
      ['lfc', '/'],
      ['finance', '/finance'],
      ['media', '/mediatheque'],
      ['ops', '/sante'],
    ]);
    await router.navigateByUrl('/mediatheque');
    expect(store.space()).toBe('media');
    await router.navigateByUrl('/sante/apres-deploiement');
    expect(store.space()).toBe('ops');
  });
});
