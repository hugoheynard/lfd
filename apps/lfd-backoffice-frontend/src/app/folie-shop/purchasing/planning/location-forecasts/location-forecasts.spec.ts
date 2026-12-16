import { TestBed } from '@angular/core/testing';
import type { FolieShopArticleForecastView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { FORECAST, UNSOLD } from '../__tests__/planning-fixture';
import { LocationForecasts } from './location-forecasts';

async function render(forecast: FolieShopArticleForecastView) {
  const fixture = TestBed.createComponent(LocationForecasts);
  fixture.componentRef.setInput('forecast', forecast);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('LocationForecasts', () => {
  it('un lieu sans vente n’a pas de chiffre, l’autre si', async () => {
    const root = await render(FORECAST);
    expect(root.textContent).toContain('3,6 semaines');
    expect(root.textContent).toContain('Pas encore connu');
    expect(root.textContent).toContain('il faut un an de ventes');
  });

  it('jamais mis en vente, le dit', async () => {
    expect((await render(UNSOLD)).textContent).toContain('aucune boutique, ni en ligne');
  });
});
