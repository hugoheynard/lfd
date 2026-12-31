import { HttpErrorResponse } from '@angular/common/http';
import { FoldPanelHostService } from 'fold-ng';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';

import { ParticularCartPanel } from '../particular-cart-panel/particular-cart-panel';
import { estimateOf, openedFor } from './particular-order-page.testing';

/** Sur petit écran, le panier d'un particulier s'ouvre en tiroir, comme celui d'un pro. */
describe('ParticularOrderPage — le panier en tiroir', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('montre une barre au lieu du panier, et l’ouvre sur la saisie de la page', async () => {
    const { fixture, page, el } = await openedFor(() => of(estimateOf(2000)));
    fixture.detectChanges();
    expect(el.querySelector('app-particular-cart')).toBeNull();
    const open = vi
      .spyOn(TestBed.inject(FoldPanelHostService), 'open')
      .mockReturnValue({ closed: Promise.resolve(undefined), close: () => undefined } as never);

    el.querySelector<HTMLButtonElement>('app-barre-panier button')?.click();

    expect(open).toHaveBeenCalledWith(
      ParticularCartPanel,
      expect.objectContaining({
        side: 'bottom',
        data: expect.objectContaining({
          personName: 'Jeanne',
          cart: page['cart'],
          route: page['route'],
          contact: null,
        }),
      }),
    );
  });

  it('fermé sans valider, rien ne part', async () => {
    const { page, place } = await openedFor(() => of(estimateOf(2000)));
    vi.spyOn(TestBed.inject(FoldPanelHostService), 'open').mockReturnValue({
      closed: Promise.resolve(undefined),
      close: () => undefined,
    } as never);
    const who = page['person']();
    if (who === null) throw new Error('personne absente');
    await page['openCart'](who);
    expect(place).not.toHaveBeenCalled();
  });
});

describe('ParticularOrderPage — les refus de la passation', () => {
  const refusal = (code: string): HttpErrorResponse =>
    new HttpErrorResponse({ status: 409, error: { code, message: 'Refus du serveur.' } });

  it('une limite passée pendant la saisie ouvre le motif', async () => {
    const { page, place, quoted } = await openedFor(() => of(estimateOf(2000)));
    await quoted();
    place.mockRejectedValueOnce(refusal('orders.cutoff.item_limit_reason_required'));
    await page['onPlace']();
    expect(page['route'].itemLimitOverriding()).toBe(true);
    expect(page['placing'].error()).toContain('Refus du serveur.');
  });
});
