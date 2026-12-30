import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AdminOrderEstimateView } from '@lfd/backoffice-contracts';
import { NEVER, of, Subject, type Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ESTIMATE_TIMEOUT_MS } from '../bounded-read';
import { EstimateDesk } from '../estimate-desk';
import { ESTIMATE_DEBOUNCE_MS, ESTIMATE_FAILED, type EstimateRequest } from '../order-estimate';

const viewOf = (message: string): AdminOrderEstimateView => ({
  amounts: null,
  cutoff: null,
  refusal: { code: 'x', message },
  warnings: [],
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function desk(ask: (payload: string) => Observable<AdminOrderEstimateView>) {
  const request = signal<EstimateRequest<string> | null>({ key: 'a', payload: 'a' });
  const created = TestBed.runInInjectionContext(() => new EstimateDesk(request, ask));
  const elapse = async (ms: number): Promise<void> => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(ms);
  };
  return { request, desk: created, elapse };
}

describe('EstimateDesk', () => {
  it('garde l’ancien devis pendant le suivant, sans le dire à jour', async () => {
    const { request, desk: held, elapse } = desk((payload) => of(viewOf(payload)));
    await elapse(ESTIMATE_DEBOUNCE_MS);
    expect(held.ready()).toBe(true);

    request.set({ key: 'b', payload: 'b' });
    TestBed.tick();
    expect(held.view()?.refusal?.message).toBe('a');
    expect(held.ready()).toBe(false);

    await elapse(ESTIMATE_DEBOUNCE_MS);
    expect(held.view()?.refusal?.message).toBe('b');
    expect(held.ready()).toBe(true);
  });

  it('un devis sans réponse finit par un échec dit', async () => {
    const { desk: held, elapse } = desk(() => NEVER);
    await elapse(ESTIMATE_DEBOUNCE_MS + ESTIMATE_TIMEOUT_MS);
    expect(held.view()?.refusal?.code).toBe(ESTIMATE_FAILED);
    expect(held.view()?.refusal?.message).toContain('n’a pas répondu');
  });

  it('jette la réponse d’une saisie quittée pendant l’attente', async () => {
    const late = new Subject<AdminOrderEstimateView>();
    let asked = 0;
    const {
      request,
      desk: held,
      elapse,
    } = desk((payload) => {
      asked += 1;
      return asked === 2 ? late : of(viewOf(payload));
    });
    await elapse(ESTIMATE_DEBOUNCE_MS);

    const refreshed = held.refresh();
    request.set({ key: 'b', payload: 'b' });
    await elapse(ESTIMATE_DEBOUNCE_MS);
    late.next(viewOf('en retard'));

    expect(await refreshed).toBeNull();
    expect(held.view()?.refusal?.message).toBe('b');
  });

  it('une saisie redevenue incomplète n’a plus de devis', async () => {
    const { request, desk: held, elapse } = desk((payload) => of(viewOf(payload)));
    await elapse(ESTIMATE_DEBOUNCE_MS);
    request.set(null);
    await elapse(0);
    expect(held.view()).toBeNull();
    expect(held.ready()).toBe(false);
  });
});
