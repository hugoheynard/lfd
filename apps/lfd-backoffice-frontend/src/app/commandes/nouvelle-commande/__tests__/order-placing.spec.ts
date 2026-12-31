import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ORDER_TOTAL_CHANGED } from '@lfd/contracts';
import type { AdminOrderEstimateView } from '@lfd/backoffice-contracts';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EstimateDesk } from '../estimate-desk';
import { ESTIMATE_DEBOUNCE_MS, type EstimateRequest } from '../order-estimate';
import { OrderPlacing } from '../order-placing';

function estimateOf(totalCents: number): AdminOrderEstimateView {
  return {
    amounts: {
      vatMethod: 'line_ht',
      lines: [],
      subtotalCents: totalCents,
      discountCents: 0,
      discountTtcCents: null,
      discounts: [],
      deliveryFeeCents: 0,
      deliveryFeeTtcCents: null,
      lateFeeCents: 0,
      lateFeeVatRatePercent: null,
      vatCents: 0,
      vatShares: [],
      pretaxCents: totalCents,
      totalCents,
    },
    cutoff: null,
    refusal: null,
    warnings: [],
  };
}

const refusal = (code: string): HttpErrorResponse =>
  new HttpErrorResponse({ status: 409, error: { code, message: 'Refus du serveur.' } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function ready() {
  let total = 100;
  const request = signal<EstimateRequest<string> | null>({ key: 'a', payload: 'a' });
  const send = vi.fn<(payload: string, total: number, key: string) => Promise<string> | null>(() =>
    Promise.resolve('ORD-1'),
  );
  const askLimitReason = vi.fn();
  const deliveryClosed = vi.fn();
  const placing = TestBed.runInInjectionContext(() => {
    const estimates = new EstimateDesk(request, () => of(estimateOf(total)));
    return new OrderPlacing<string, string>({
      request,
      estimates,
      send,
      changeText: (before, after) => `${String(before.totalCents)} → ${String(after.totalCents)}`,
      askLimitReason,
      deliveryClosed,
    });
  });
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(ESTIMATE_DEBOUNCE_MS);
  return {
    placing,
    request,
    send,
    askLimitReason,
    deliveryClosed,
    reprice: (cents: number): void => {
      total = cents;
    },
  };
}

describe('OrderPlacing — passer la commande', () => {
  it('part au total vu ; le geste suivant prend une autre clé', async () => {
    const { placing, send } = await ready();
    expect(await placing.place()).toEqual({ payload: 'a', placed: 'ORD-1' });
    await placing.place();
    expect(send.mock.calls.map(([, total]) => total)).toEqual([100, 100]);
    expect(send.mock.calls[0]?.[2]).not.toBe(send.mock.calls[1]?.[2]);
  });

  it('🔴 un double clic n’envoie qu’une fois', async () => {
    const { placing, send } = await ready();
    const first = placing.place();
    expect(await placing.place()).toBeNull();
    await first;
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('sans devis de la saisie courante, rien ne part', async () => {
    const { placing, request, send } = await ready();
    request.set({ key: 'b', payload: 'b' });
    expect(await placing.place()).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it('🔴 total changé : l’écart se dit, et la même clé repart au nouveau total', async () => {
    const { placing, send, reprice, request } = await ready();
    send.mockRejectedValueOnce(refusal(ORDER_TOTAL_CHANGED));
    reprice(120);
    expect(await placing.place()).toBeNull();
    expect(placing.totalChange()).toBe('100 → 120');
    expect(placing.error()).toBeNull();

    await placing.place();
    expect(send.mock.calls.map(([, total]) => total)).toEqual([100, 120]);
    expect(send.mock.calls[1]?.[2]).toBe(send.mock.calls[0]?.[2]);
    expect(placing.totalChange()).toBeNull();
    request.set(null);
    expect(placing.totalChange()).toBeNull();
  });

  it('chaque refus mène à sa sortie, et garde la clé', async () => {
    const { placing, send, askLimitReason, deliveryClosed } = await ready();
    send.mockRejectedValueOnce(refusal('orders.cutoff.item_limit_reason_required'));
    await placing.place();
    expect(askLimitReason).toHaveBeenCalledTimes(1);
    expect(placing.error()).toContain('Refus du serveur.');

    send.mockRejectedValueOnce(refusal('orders.delivery.closed_for_audience'));
    await vi.advanceTimersByTimeAsync(0);
    await placing.place();
    expect(deliveryClosed).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[1]?.[2]).toBe(send.mock.calls[0]?.[2]);
    expect(placing.submitting()).toBe(false);
  });
});
