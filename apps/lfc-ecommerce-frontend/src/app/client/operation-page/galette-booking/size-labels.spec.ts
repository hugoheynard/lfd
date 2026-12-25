import { describe, expect, it } from 'vitest';

import { sizeLabels } from './size-labels';

describe('sizeLabels', () => {
  it('ne garde que ce qui distingue les tailles', () => {
    expect(sizeLabels(['Galette des rois 4 personnes', 'Galette des rois 6 personnes'])).toEqual([
      '4 personnes',
      '6 personnes',
    ]);
  });

  it('garde le nom entier d’un article seul, ou qui n’ajoute rien', () => {
    expect(sizeLabels(['Galette des rois'])).toEqual(['Galette des rois']);
    expect(sizeLabels(['Galette', 'Galette briochée'])).toEqual(['Galette', 'briochée']);
  });
});
