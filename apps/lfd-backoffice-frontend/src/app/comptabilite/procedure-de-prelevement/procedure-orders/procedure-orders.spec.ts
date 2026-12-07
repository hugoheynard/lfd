import { describe, expect, it } from 'vitest';

import { namesOf } from './procedure-orders';

describe('namesOf — le client dans la table des commandes', () => {
  it("met l'enseigne en tête et la raison sociale dessous", () => {
    expect(namesOf({ tradeName: 'Le Port', companyName: 'Hôtel du Port SARL' })).toEqual({
      primaryName: 'Le Port',
      secondaryName: 'Hôtel du Port SARL',
    });
  });

  it("n'écrit que la raison sociale quand la fiche n'a pas d'enseigne", () => {
    expect(namesOf({ tradeName: '  ', companyName: 'Hôtel du Port SARL' })).toEqual({
      primaryName: 'Hôtel du Port SARL',
      secondaryName: null,
    });
  });

  it("ne répète pas un nom quand l'enseigne est la raison sociale", () => {
    expect(namesOf({ tradeName: 'Chalet', companyName: 'Chalet' })).toEqual({
      primaryName: 'Chalet',
      secondaryName: null,
    });
  });
});
