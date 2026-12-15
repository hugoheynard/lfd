import { describe, expect, it } from 'vitest';

import { WORKSPACES } from '../workspaces';

/**
 * La Comptabilité de La Folie Coffee est une page à onglets, pas un espace à
 * menu secondaire (décidé par Hugo le 2026-12-15). Et ce qui l'a quittée n'est
 * plus proposé nulle part sous son ancienne adresse.
 */
describe('la Comptabilité au menu', () => {
  it('n’a pas de vues de rail, ni ses anciennes adresses ailleurs', () => {
    expect(Object.keys(WORKSPACES)).not.toContain('comptabilite');
    const links = Object.values(WORKSPACES).flatMap((workspace) =>
      workspace.views.map((view) => view.link),
    );
    expect(links.filter((link) => link.startsWith('/comptabilite'))).toEqual([]);
  });
});
