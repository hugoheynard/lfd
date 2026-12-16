import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopArticleForecastView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { vocabulariesView } from '../../../__tests__/vocabularies-fixture';
import { VocabulariesService } from '../../../data/vocabularies.service';
import { settled } from '../../../stock/__tests__/settled';
import { grant, READ } from '../../__tests__/purchasing-fixture';
import { FORECAST, READ_CATALOGUE, UNSOLD } from '../__tests__/planning-fixture';
import { PlanningService } from '../data/planning.service';
import { ForecastsPage } from './forecasts-page';

async function render(articles: readonly FolieShopArticleForecastView[], granted = READ_CATALOGUE) {
  const forecasts = vi.fn(async (_categoryId: string | null, _page: unknown) => ({
    today: '2026-12-16',
    total: 120,
    truncated: false,
    articles,
  }));
  const read = vi.fn(async () => vocabulariesView());
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: PlanningService, useValue: { forecasts } },
      { provide: VocabulariesService, useValue: { read } },
    ],
  });
  const fixture = TestBed.createComponent(ForecastsPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, forecasts, read };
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

  it('sans le droit du catalogue, pas de filtre et aucun appel refusé', async () => {
    const { root, read } = await render([FORECAST], READ);
    expect(read).not.toHaveBeenCalled();
    expect(root.querySelector('app-category-field')).toBeNull();
  });
});
