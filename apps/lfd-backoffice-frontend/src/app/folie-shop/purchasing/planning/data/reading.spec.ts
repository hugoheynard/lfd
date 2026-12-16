import { describe, expect, it } from 'vitest';

import { Reading } from './reading';

describe('Reading', () => {
  it('une réponse en retard ne remplace pas la bonne', async () => {
    const answers: ((value: string) => void)[] = [];
    const reading = new Reading(() => new Promise<string>((resolve) => answers.push(resolve)));
    const first = reading.restart();
    const second = reading.restart();
    answers[1]?.('bonne');
    await second;
    answers[0]?.('en retard');
    await first;
    expect(reading.value()).toBe('bonne');
  });

  it('une relecture refusée efface la valeur, et garde le refus', async () => {
    let online = true;
    const reading = new Reading(() =>
      online ? Promise.resolve('lu') : Promise.reject(new Error('panne')),
    );
    await reading.restart();
    online = false;
    await reading.refresh();
    expect(reading.value()).toBeNull();
    expect(reading.failure()).not.toBeNull();
  });
});
