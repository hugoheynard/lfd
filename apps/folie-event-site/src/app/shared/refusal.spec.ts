import { HttpErrorResponse } from '@angular/common/http';

import { refusalOf } from './refusal';

const refused = (status: number, error: unknown = null) => new HttpErrorResponse({ status, error });

describe('refusalOf', () => {
  it("dit la phrase de l'API", () => {
    expect(refusalOf(refused(409, { message: 'Complet.' }))).toBe('Complet.');
  });

  it.each([
    [500, 'Réessayez dans une minute'],
    [503, 'Réessayez dans une minute'],
    [429, 'Trop de demandes'],
    [0, 'Pas de connexion'],
    [400, 'Réessayez dans une minute'],
  ])('sur un %s, dit une phrase à nous, sans le détail de la panne', (status, words) => {
    expect(
      refusalOf(refused(status, status === 500 ? { message: 'pile Prisma' } : null)),
    ).toContain(words);
  });
});
