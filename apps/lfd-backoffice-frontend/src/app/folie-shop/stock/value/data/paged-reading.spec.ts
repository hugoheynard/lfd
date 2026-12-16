import { describe, expect, it, vi } from 'vitest';

import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { PagedReading, VALUE_PAGE_SIZE } from './paged-reading';

describe('PagedReading', () => {
  it('garde la page d’avant quand la suivante est refusée, avec les mots du serveur', async () => {
    const read = vi.fn(async () => ({ count: 120 }));
    const reading = new PagedReading(read);
    await reading.restart();
    read.mockRejectedValueOnce(httpRefusal('Le 2 n’est pas fini.'));
    await reading.open(2);
    expect(read).toHaveBeenLastCalledWith({ offset: VALUE_PAGE_SIZE, limit: VALUE_PAGE_SIZE });
    expect(reading.value()).toEqual({ count: 120 });
    expect(reading.page()).toBe(1);
    expect(reading.failure()).toBe('Le 2 n’est pas fini.');
  });

  it('une réponse en retard ne remplace pas la bonne', async () => {
    const answers: ((value: { count: number }) => void)[] = [];
    const reading = new PagedReading(
      () => new Promise<{ count: number }>((resolve) => answers.push(resolve)),
    );
    const first = reading.restart();
    const second = reading.restart();
    answers[1]?.({ count: 2 });
    answers[0]?.({ count: 1 });
    await Promise.all([first, second]);
    expect(reading.count()).toBe(2);
  });
});
