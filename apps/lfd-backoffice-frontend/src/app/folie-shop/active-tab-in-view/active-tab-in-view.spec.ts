import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FoldViewNavComponent } from 'fold-ng';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ActiveTabInView } from './active-tab-in-view';

const BAR_WIDTH = 300;
const TAB_WIDTH = 100;

@Component({
  imports: [ActiveTabInView, FoldViewNavComponent],
  template: `<fold-view-nav direction="horizontal" [items]="items" [appActiveTabInView]="4" />`,
})
class Tabs {
  protected readonly items = ['a', 'b', 'c', 'd', 'e'].map((key) => ({ key, label: key }));
}

afterEach(() => vi.restoreAllMocks());

describe('ActiveTabInView', () => {
  /** Régression : à 375 px, « Valeur », ouvert, était hors de l'écran. */
  it('centre l’onglet ouvert dans la rangée', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const rank = [...(this.parentElement?.children ?? [])].indexOf(this);
      return this.matches('button')
        ? new DOMRect(rank * TAB_WIDTH, 0, TAB_WIDTH, 40)
        : new DOMRect(0, 0, BAR_WIDTH, 40);
    });
    const fixture = TestBed.createComponent(Tabs);
    await fixture.whenStable();
    const bar = (fixture.nativeElement as HTMLElement).querySelector('fold-view-nav');
    // Le cinquième commence à 400 : centré, 100 le précèdent à l'écran.
    expect(bar?.scrollLeft).toBe(300);
  });
});
