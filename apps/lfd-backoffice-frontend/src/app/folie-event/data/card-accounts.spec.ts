import { describe, expect, it } from 'vitest';

import { refusal } from '../__tests__/fixtures';
import { CardAccounts } from './card-accounts';

describe('CardAccounts', () => {
  it('jette une réponse en retard sur la société choisie depuis', async () => {
    const accounts = new CardAccounts();
    let answer = (_names: { accounts: readonly string[] }): void => undefined;
    const late = accounts.follow(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    await accounts.follow(async () => ({ accounts: ['compte-b'] }));
    answer({ accounts: ['compte-a'] });
    await late;
    expect(accounts.ready()).toEqual(['compte-b']);
  });

  it('un échec se dit et se relit ; personne pour qui lire, rien ne se dit', async () => {
    const accounts = new CardAccounts();
    let down = true;
    await accounts.follow(async () => {
      if (down) {
        throw refusal('Base en maintenance.');
      }
      return { accounts: [] };
    });
    expect(accounts.error()).toContain('maintenance');
    expect(accounts.noneReady()).toBe(false);
    down = false;
    await accounts.reload();
    expect(accounts.error()).toBeNull();
    expect(accounts.noneReady()).toBe(true);
    await accounts.follow(null);
    expect(accounts.ready()).toBeNull();
  });
});
