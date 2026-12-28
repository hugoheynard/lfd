import { describe, expect, it } from 'vitest';

import { ServedAmount } from './served-amount';

describe('ServedAmount', () => {
  it('jette la réponse d’une sélection dépassée', async () => {
    const amount = new ServedAmount();
    let answerFirst: (cents: number) => void = () => undefined;
    const first = amount.follow(
      () =>
        new Promise((resolve) => {
          answerFirst = resolve;
        }),
    );
    await amount.follow(async () => 3000);
    answerFirst(1500);
    await first;
    expect(amount.cents()).toBe(3000);
  });

  it('un échec laisse le montant inconnu et le dit ; ne rien choisir l’efface', async () => {
    const amount = new ServedAmount();
    await amount.follow(async () => Promise.reject(new Error('panne')));
    expect(amount.cents()).toBeNull();
    expect(amount.failed()).toBe(true);
    await amount.follow(null);
    expect(amount.failed()).toBe(false);
  });
});
