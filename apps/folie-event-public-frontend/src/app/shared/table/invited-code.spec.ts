import { TestBed } from '@angular/core/testing';

import { InvitedCode, readCode } from './invited-code';

describe('le code reçu d’un ami', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it.each([
    ['abcd-2345', 'ABCD2345'],
    [' ABCD 2345 ', 'ABCD2345'],
    ['ABCD234', null],
    ['ABCD0345', null],
    ['', null],
  ])('lit « %s »', (typed, code) => {
    expect(readCode(typed)).toBe(code);
  });

  it('se garde le temps de l’onglet, jamais dans un stockage durable', () => {
    const invited = TestBed.inject(InvitedCode);
    invited.keep('ABCD2345');
    expect(invited.read()).toBe('ABCD2345');
    expect(localStorage.length).toBe(0);
    invited.forget();
    expect(invited.read()).toBeNull();
  });
});
