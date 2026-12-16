import { describe, expect, it } from 'vitest';

import { isStrayTyping } from './stray-typing';

function typed(html: string, key: string, init: KeyboardEventInit = {}): boolean {
  document.body.innerHTML = html;
  let stray = false;
  document.addEventListener(
    'keydown',
    (event) => {
      stray = isStrayTyping(event);
    },
    { once: true },
  );
  (document.body.querySelector('[data-focus]') ?? document.body).dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, ...init }),
  );
  return stray;
}

describe('isStrayTyping', () => {
  it('reprend une frappe partie dans le vide ou sur un bouton', () => {
    expect(typed('', '3')).toBe(true);
    expect(typed('<button data-focus>Corriger</button>', '3')).toBe(true);
  });

  it('laisse une frappe à qui l’attend, et les touches qui font agir', () => {
    expect(typed('<input data-focus />', '3')).toBe(false);
    expect(typed('<button aria-haspopup="listbox" data-focus></button>', 'a')).toBe(false);
    expect(typed('<div role="dialog"><button data-focus></button></div>', 'a')).toBe(false);
    expect(typed('<button data-focus></button>', 'Enter')).toBe(false);
    expect(typed('<button data-focus></button>', ' ')).toBe(false);
    expect(typed('', 'c', { metaKey: true })).toBe(false);
  });
});
