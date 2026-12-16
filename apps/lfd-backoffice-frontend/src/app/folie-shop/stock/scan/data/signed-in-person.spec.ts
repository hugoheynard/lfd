import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { StaffToken } from '../../../../auth/staff-token';
import { AnotherPersonError, sendFailureOf } from './send-failure';
import { SignedInPerson } from './signed-in-person';

const tokenOf = (sub: string, issue = 1): string =>
  `x.${btoa(JSON.stringify({ sub, iat: issue }))}.y`;

function boot(first: string) {
  let bearer = first;
  let meId = 'u1';
  const get = vi.fn(() => of({ id: meId }));
  TestBed.configureTestingModule({
    providers: [
      { provide: HttpClient, useValue: { get } },
      { provide: StaffToken, useValue: { bearer: async () => bearer } },
    ],
  });
  return {
    person: TestBed.inject(SignedInPerson),
    get,
    become: (token: string, id: string): void => {
      bearer = token;
      meId = id;
    },
  };
}

describe('SignedInPerson', () => {
  it('ne demande qui est connecté qu’une fois, même quand le jeton se renouvelle', async () => {
    const { person, get, become } = boot(tokenOf('auth0|ana'));
    await person.assertStill('u1');
    become(tokenOf('auth0|ana', 2), 'u1');
    await person.assertStill('u1');
    expect(get).toHaveBeenCalledOnce();
  });

  // Régression : l'onglet resté ouvert au nom d'Ana envoyait avec le jeton de Bob.
  it('refuse d’envoyer quand le poste est passé à quelqu’un d’autre', async () => {
    const { person, become } = boot(tokenOf('auth0|ana'));
    await person.assertStill('u1');
    become(tokenOf('auth0|bob'), 'u2');
    await expect(person.assertStill('u1')).rejects.toBeInstanceOf(AnotherPersonError);
    become(tokenOf('auth0|ana'), 'u1');
    await expect(person.assertStill('u1')).resolves.toBeUndefined();
  });

  it('la file garde tout, et dit quoi faire', () => {
    expect(sendFailureOf(new AnotherPersonError())).toMatchObject({ kind: 'signed_out' });
  });
});
