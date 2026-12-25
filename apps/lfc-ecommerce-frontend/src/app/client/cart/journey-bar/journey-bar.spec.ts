import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { OrderContextStore } from '../../order-context.store';
import { ClientAudience } from '../../client-audience.service';
import { OrderDoors } from '../../shop/order-doors';
import { ClientCart } from '../client-cart.service';
import { JourneyBar } from './journey-bar';

function boot(): {
  fixture: ComponentFixture<JourneyBar>;
  doors: { resume: ReturnType<typeof vi.fn>; delivery: ReturnType<typeof vi.fn> };
  navigate: ReturnType<typeof vi.fn>;
} {
  localStorage.clear();
  const doors = {
    resume: vi.fn(() => Promise.resolve(true)),
    delivery: vi.fn(() => Promise.resolve(true)),
  };
  const navigate = vi.fn(() => Promise.resolve(true));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [JourneyBar],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: OrderDoors, useValue: doors },
      { provide: ClientAudience, useValue: { current: signal('b2c') } },
      { provide: Router, useValue: { navigateByUrl: navigate } },
      {
        provide: ClientCart,
        useValue: { count: signal(2), totals: signal({ discountCents: 0, totalCents: 500 }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(JourneyBar);
  return { fixture, doors, navigate };
}

const button = (fixture: ComponentFixture<JourneyBar>): HTMLButtonElement | null =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.pay');

/** La barre hors de la boutique (`commandes/passation/parcours-de-service.md`). */
describe('JourneyBar', () => {
  it('reprend le parcours à l’étape qui manque', () => {
    const { fixture, doors } = boot();
    TestBed.inject(OrderContextStore).draft.set({ mode: 'pickup' });
    fixture.detectChanges();

    button(fixture)?.click();

    expect(doors.resume).toHaveBeenCalledOnce();
  });

  // Régression : « Régler » menait à la boutique au lieu du panier (Hugo, 2026-12-25).
  it('« Régler » ouvre le panier à confirmer, sur la page où l’on est', async () => {
    const { fixture, navigate } = boot();
    TestBed.inject(OrderContextStore).choice.set({
      mode: 'pickup',
      place: 'Le Labo',
      at: 'au Labo',
      address: 'Val d’Isère',
      pickupAddressId: 'pick_labo',
      slot: '7 h – 8 h',
      window: { start: '07:00', end: '08:00' },
      date: '2099-01-06',
    });
    // jsdom n'a pas `matchMedia`, que le panier lit pour choisir son côté.
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const open = vi.spyOn(TestBed.inject(FoldPanelHostService), 'open');
    fixture.detectChanges();

    button(fixture)?.click();

    await vi.waitFor(() => expect(open).toHaveBeenCalledOnce(), { timeout: 5_000 });
    expect(navigate).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
