import { HttpErrorResponse } from '@angular/common/http';
import { ORDER_TOTAL_CHANGED } from '@lfd/contracts';
import type { AdminOrderEstimateView } from '@lfd/backoffice-contracts';
import { of, throwError, type Observable } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { estimateOf, openedFor } from './particular-order-page.testing';

/** Une saisie complète, son premier devis demandé. */
async function entered(first: () => Observable<AdminOrderEstimateView>) {
  const opened = await openedFor(first);
  await opened.quoted();
  return opened;
}

const totalChanged = (): HttpErrorResponse =>
  new HttpErrorResponse({ status: 409, error: { code: ORDER_TOTAL_CHANGED, message: 'Changé.' } });

describe('ParticularOrderPage — le total', () => {
  /** Régression : l'écran gardait l'ancien total, et chaque clic était refusé. */
  it('total changé : dit l’écart, et repasse au nouveau total sous la même clé', async () => {
    const { fixture, page, el, estimate, place } = await entered(() => of(estimateOf(2000)));
    place.mockRejectedValueOnce(totalChanged());
    estimate.mockReturnValue(of(estimateOf(2100)));

    await page['onPlace']();
    fixture.detectChanges();

    const change = el.querySelector('[data-total-changed]');
    expect(change?.textContent).toContain('20,00');
    expect(change?.textContent).toContain('21,00');
    expect(el.querySelector('[data-place-error]')).toBeNull();

    change?.querySelector<HTMLButtonElement>('[data-place-new-total]')?.click();
    await fixture.whenStable();

    expect(place.mock.calls.map(([body]) => body.expectedTotalCents)).toEqual([2000, 2100]);
    expect(place.mock.calls[1]?.[1]).toBe(place.mock.calls[0]?.[1]);
    expect(page['placed']()?.orderNumber).toBe('CMD-1');
  });

  it('l’écart ne vaut que pour la saisie refusée : la changer l’efface', async () => {
    const { page, estimate, place } = await entered(() => of(estimateOf(2000)));
    place.mockRejectedValueOnce(totalChanged());
    estimate.mockReturnValue(of(estimateOf(2100)));
    await page['onPlace']();
    expect(page['placing'].totalChange()).not.toBeNull();

    page['cart'].setQuantity('S1', 3);

    expect(page['placing'].totalChange()).toBeNull();
    expect(page['estimateReady']()).toBe(false);
  });

  /** Régression : un devis en échec laissait « Calcul du montant… » sans fin ni raison. */
  it('un devis en échec se dit, et « Recalculer » le redemande', async () => {
    const { fixture, page, el, estimate } = await entered(() =>
      throwError(() => new Error('réseau')),
    );
    expect(el.textContent).toContain('Le montant n’a pas pu être calculé');
    expect(el.querySelector('[data-validate]')).toBeNull();

    estimate.mockReturnValue(of(estimateOf(2000)));
    el.querySelector<HTMLButtonElement>('[data-retry-estimate]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(page['estimateReady']()).toBe(true);
    expect(el.querySelector('[data-validate]')).not.toBeNull();
    expect(el.querySelector('[data-retry-estimate]')).toBeNull();
  });
});
