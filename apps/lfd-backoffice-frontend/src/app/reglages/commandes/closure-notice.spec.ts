import { describe, expect, it } from 'vitest';

import { closureNotice } from './closure-notice';

describe('closureNotice', () => {
  it('ne dit rien quand tout est ouvert', () => {
    expect(closureNotice({ ordersOpenToB2b: true, ordersOpenToB2c: true }, 3)).toBeNull();
  });

  it.each([
    [false, true, 'aux pros', 'les commandes des pros'],
    [true, false, 'aux particuliers', 'les commandes des particuliers'],
    [false, false, 'à tous', 'toutes les commandes'],
  ])('pros %s, particuliers %s : fermée %s', (b2b, b2c, who, refused) => {
    const notice = closureNotice({ ordersOpenToB2b: b2b, ordersOpenToB2c: b2c }, 0);

    expect(notice?.title).toBe(`La boutique est fermée ${who}`);
    expect(notice?.body).toContain(refused);
  });

  it.each([
    [0, 'Aucune exemption active'],
    [1, '1 exemption active : ce client'],
    [2, '2 exemptions actives : ces clients'],
  ])('compte %s exemption(s)', (count, sentence) => {
    const notice = closureNotice({ ordersOpenToB2b: false, ordersOpenToB2c: true }, count);

    expect(notice?.exemptions).toContain(sentence);
  });
});
