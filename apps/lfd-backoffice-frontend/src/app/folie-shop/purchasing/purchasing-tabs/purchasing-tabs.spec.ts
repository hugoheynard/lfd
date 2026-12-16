import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { grant, READ } from '../__tests__/purchasing-fixture';
import { PurchasingTabs } from './purchasing-tabs';

async function linksOf(granted: readonly StaffPermission[]): Promise<readonly string[]> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideRouter([]), grant(granted)] });
  const fixture = TestBed.createComponent(PurchasingTabs);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return [...root.querySelectorAll('a')].map((link) => link.getAttribute('href') ?? '');
}

describe('PurchasingTabs', () => {
  it('mène à cinq vues dont aucune adresse n’est préfixe d’une autre', async () => {
    const links = await linksOf([...READ, 'folie_shop_stock_value:read']);
    expect(links).toHaveLength(5);
    for (const link of links) {
      expect(links.filter((other) => other.startsWith(link))).toEqual([link]);
    }
  });

  it('ne propose que ce que la personne peut ouvrir', async () => {
    expect(await linksOf(READ)).not.toContain('/folie-shop/achats/factures');
    expect(await linksOf(['folie_shop_stock_value:read'])).toEqual(['/folie-shop/achats/factures']);
  });
});
