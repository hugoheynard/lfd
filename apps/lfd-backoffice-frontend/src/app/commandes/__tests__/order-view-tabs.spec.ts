import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { ORDER_VIEW_TAB_STATE, injectOrderViewTab, localOrderViewTab } from '../order-view-tabs';

/**
 * Une fiche ouverte dans un panneau tient son onglet en mémoire : l'adresse
 * est celle de la liste derrière, et rien ne doit s'y écrire.
 */
describe('injectOrderViewTab', () => {
  it('préfère l’état fourni par le panneau à l’adresse', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ORDER_VIEW_TAB_STATE, useFactory: localOrderViewTab },
      ],
    });
    const state = TestBed.runInInjectionContext(() => injectOrderViewTab());

    expect(state.tab()).toBe('detail');
    state.choose('history');
    expect(state.tab()).toBe('history');
  });

  it('chaque état en mémoire part de « Détail »', () => {
    const first = localOrderViewTab();
    first.choose('documents');
    expect(localOrderViewTab().tab()).toBe('detail');
  });
});
