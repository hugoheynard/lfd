import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { analyticsRoutes } from '../../../analytics/analytics.routes';
import { comptabiliteRoutes } from '../../../comptabilite/comptabilite.routes';
import { financeRoutes } from '../../../finance/finance.routes';
import {
  LEGACY_FINANCE_PATHS,
  LEGACY_FINANCE_REDIRECTS,
} from '../../../finance/legacy-finance.redirect';
import { ANALYTICS_VIEWS, FINANCE_VIEWS } from '../../workspace-rail/workspaces';
import { APP_SPACES, spaceOfUrl } from '../app-spaces';

@Component({ standalone: true, template: '' })
class Blank {}

describe('la table des espaces', () => {
  it('range chaque préfixe dans un seul espace', () => {
    const prefixes = APP_SPACES.flatMap((space) => space.prefixes);
    expect(new Set(prefixes).size).toBe(prefixes.length);
  });

  it('range chaque vue Finance dans l’espace Finance', () => {
    for (const view of FINANCE_VIEWS) {
      expect(spaceOfUrl(view.link)).toBe('finance');
    }
  });

  it('range chaque vue Analytics dans l’espace Analytics, et chacune a sa route', () => {
    const paths = analyticsRoutes[0]?.children?.map((child) => child.path) ?? [];
    for (const view of ANALYTICS_VIEWS) {
      expect(spaceOfUrl(view.link)).toBe('analytics');
      expect(paths).toContain(view.key);
    }
  });

  it('garde l’adresse /analytics, qui mène au chiffre d’affaires', () => {
    const landing = analyticsRoutes[0]?.children?.find((child) => child.path === '');
    expect(landing?.redirectTo).toBe('chiffre-d-affaires');
    expect(spaceOfUrl('/analytics')).toBe('analytics');
  });

  it('range l’Admin dans son espace, et la Comptabilité LFC en LFC', () => {
    expect(spaceOfUrl('/admin/utilisateurs')).toBe('admin');
    expect(spaceOfUrl('/finance/factures/inv_1?x=1#a')).toBe('finance');
    expect(spaceOfUrl('/comptabilite/pointage')).toBe('lfc');
    expect(spaceOfUrl('/documentation')).toBe('lfc');
    expect(spaceOfUrl('/')).toBe('lfc');
  });

  it('range la Médiathèque et Ops chacune dans son espace, sous-pages comprises', () => {
    expect(spaceOfUrl('/mediatheque')).toBe('media');
    expect(spaceOfUrl('/mediatheque?image=img_1')).toBe('media');
    expect(spaceOfUrl('/sante')).toBe('ops');
    expect(spaceOfUrl('/sante/apres-deploiement')).toBe('ops');
    // La page d'aide sur la médiathèque reste de la documentation.
    expect(spaceOfUrl('/documentation/mediatheque')).toBe('lfc');
  });

  it('range la Folie Shop dans son espace, sous-pages comprises', () => {
    expect(spaceOfUrl('/folie-shop')).toBe('folie-shop');
    expect(spaceOfUrl('/folie-shop/tailles/sc_1')).toBe('folie-shop');
    expect(spaceOfUrl('/folie-shopping')).toBe('lfc');
  });

  it('met les trois applications en tête, dans l’ordre de Hugo, et range Folie Events', () => {
    expect(APP_SPACES.slice(0, 3).map(({ label }) => label)).toEqual([
      'La Folie Coffee',
      'Folie Shop',
      'Folie Events',
    ]);
    expect(spaceOfUrl('/folie-event/rendez-vous/re_1/modifier')).toBe('folie-event');
    // Les événements du café gardent leur espace.
    expect(spaceOfUrl('/evenements')).toBe('lfc');
  });

  it('ne reconnaît qu’un segment entier', () => {
    expect(spaceOfUrl('/financement')).toBe('lfc');
    expect(spaceOfUrl('/administration')).toBe('lfc');
  });
});

describe('les anciennes adresses Finance', () => {
  it('ont chacune leur route Finance', () => {
    const finance = financeRoutes[0]?.children?.map((child) => child.path) ?? [];
    for (const path of LEGACY_FINANCE_PATHS) {
      expect(finance).toContain(path);
    }
  });

  it('sont toutes renvoyées depuis /comptabilite, et aucune n’y a plus d’écran', () => {
    const children = comptabiliteRoutes[0]?.children ?? [];
    for (const path of LEGACY_FINANCE_PATHS) {
      const routes = children.filter((child) => child.path === path);
      expect(routes).toHaveLength(1);
      expect(routes[0]?.loadComponent).toBeUndefined();
      expect(typeof routes[0]?.redirectTo).toBe('function');
    }
  });

  it.each([
    ['/comptabilite/entites-juridiques', '/finance/entites-juridiques'],
    [
      '/comptabilite/entites-juridiques/le1#limite-de-depot',
      '/finance/entites-juridiques/le1#limite-de-depot',
    ],
    ['/comptabilite/recap-des-factures?mois=2026-11', '/finance/recap-des-factures?mois=2026-11'],
    ['/comptabilite/factures/inv_1', '/finance/factures/inv_1'],
    ['/comptabilite/chorus-pro', '/finance/chorus-pro'],
    ['/comptabilite/liens-de-paiement?onglet=libres', '/finance/liens-de-paiement?onglet=libres'],
    ['/comptabilite/lien-de-paiement-d-essai', '/finance/lien-de-paiement-d-essai'],
    ['/comptabilite/virements-en-retard', '/finance/virements-en-retard'],
    ['/comptabilite/prelevement-d-essai', '/finance/prelevement-d-essai'],
    ['/comptabilite/nos-etablissements', '/finance/nos-etablissements'],
  ])('%s mène à %s', async (from, to) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'comptabilite', children: LEGACY_FINANCE_REDIRECTS },
          { path: 'finance', children: [{ path: '**', component: Blank }] },
        ]),
      ],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl(from);
    expect(router.url).toBe(to);
  });
});
