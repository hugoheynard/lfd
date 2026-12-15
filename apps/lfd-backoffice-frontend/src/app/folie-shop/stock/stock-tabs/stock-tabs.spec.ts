import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { StockTabs } from './stock-tabs';

describe('StockTabs', () => {
  it('mène à quatre vues dont aucune adresse n’est préfixe d’une autre', async () => {
    TestBed.configureTestingModule({ imports: [StockTabs], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(StockTabs);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const links = [...root.querySelectorAll('a')].map((link) => link.getAttribute('href') ?? '');
    expect(links).toHaveLength(4);
    for (const link of links) {
      expect(links.filter((other) => other.startsWith(link))).toEqual([link]);
    }
  });
});
