import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { PurchasingTabs } from './purchasing-tabs';

describe('PurchasingTabs', () => {
  it('mène à trois vues dont aucune adresse n’est préfixe d’une autre', async () => {
    TestBed.configureTestingModule({ imports: [PurchasingTabs], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(PurchasingTabs);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const links = [...root.querySelectorAll('a')].map((link) => link.getAttribute('href') ?? '');
    expect(links).toHaveLength(3);
    for (const link of links) {
      expect(links.filter((other) => other.startsWith(link))).toEqual([link]);
    }
  });
});
