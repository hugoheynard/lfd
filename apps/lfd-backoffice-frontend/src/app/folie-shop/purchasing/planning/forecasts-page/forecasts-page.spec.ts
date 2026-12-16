import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopArticleForecastView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { MUGS } from '../../__tests__/directory-fixture';
import { grant, READ } from '../../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import { FORECAST, UNSOLD } from '../__tests__/planning-fixture';
import { PlanningService } from '../data/planning.service';
import { ForecastsPage } from './forecasts-page';

async function render(articles: readonly FolieShopArticleForecastView[]) {
  const forecasts = vi.fn(async (_categoryId: string | null, _page: unknown) => ({
    today: '2026-12-16',
    total: 120,
    truncated: false,
    articles,
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(READ),
      { provide: PlanningService, useValue: { forecasts } },
      { provide: PurchasingReferencesService, useValue: { categories: async () => [MUGS] } },
    ],
  });
  const fixture = TestBed.createComponent(ForecastsPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, forecasts };
}

describe('ForecastsPage', () => {
  it('dit la vitesse, la couverture par lieu et la fiabilité en mots', async () => {
    const { root } = await render([FORECAST]);
    expect(root.textContent).toContain('2,5');
    expect(root.textContent).toContain('Boutique Val : 3,6 semaines');
    expect(root.textContent).toContain('2 semaines de ventes seulement.');
    expect(root.querySelector('[data-nothing-observed]')).toBeNull();
    expect(root.querySelector('fold-paginator')).not.toBeNull();
  });

  it('sans historique, l’explique et n’affiche aucun chiffre', async () => {
    const { root } = await render([UNSOLD]);
    expect(root.querySelector('[data-nothing-observed]')?.textContent).toContain('normal au début');
    expect(root.textContent).toContain('Pas encore connu');
    expect(root.querySelector('tbody')?.textContent).not.toMatch(/\d semaine/u);
  });

  it('une catégorie choisie repart de la première page', async () => {
    const { fixture, page, forecasts } = await render([FORECAST]);
    page.categoryId.set('cat_mugs');
    await settled(fixture);
    expect(forecasts.mock.calls.map(([categoryId, query]) => [categoryId, query])).toEqual([
      [null, { offset: 0, limit: 50 }],
      ['cat_mugs', { offset: 0, limit: 50 }],
    ]);
  });
});
