import { NEVER, of, TimeoutError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  boundedEstimate,
  boundedRead,
  ESTIMATE_TIMEOUT_MS,
  SHELF_READ_TIMEOUT_MS,
} from '../bounded-read';

/** Régression : une réponse perdue laissait « Lecture du stock de la vitrine… » sans fin. */
describe('les lectures bornées de la saisie', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('🔴 une lecture sans réponse échoue à l’échéance', async () => {
    const read = boundedRead(new Promise<string>(() => undefined), SHELF_READ_TIMEOUT_MS);
    const failed = expect(read).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(SHELF_READ_TIMEOUT_MS);
    await failed;
  });

  it('rend la réponse arrivée à temps', async () => {
    await expect(boundedRead(Promise.resolve('lu'), SHELF_READ_TIMEOUT_MS)).resolves.toBe('lu');
  });

  it('transmet l’échec du serveur tel quel', async () => {
    const refusal = new Error('refusé');
    await expect(boundedRead(Promise.reject(refusal), SHELF_READ_TIMEOUT_MS)).rejects.toBe(refusal);
  });

  it('🔴 une estimation sans réponse échoue à l’échéance', () => {
    const failure = vi.fn();
    boundedEstimate(NEVER).subscribe({ error: failure });
    vi.advanceTimersByTime(ESTIMATE_TIMEOUT_MS - 1);
    expect(failure).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(failure).toHaveBeenCalledWith(expect.any(TimeoutError));
  });

  it('rend l’estimation arrivée à temps', () => {
    const next = vi.fn();
    boundedEstimate(of(12)).subscribe(next);
    expect(next).toHaveBeenCalledWith(12);
  });
});
