import { describe, expect, it } from 'vitest';

import { COMPTABILITE_VIEWS, WORKSPACES } from '../workspaces';

/**
 * **« Prélèvement du mois » est retiré** (Hugo, 2026-10-24) : la procédure de
 * prélèvement en a repris les factures de la période, les bons à constater,
 * l'aperçu et les retours. Son adresse est dégagée sans renvoi ; aucune
 * entrée — rail, onglets, tuiles du lanceur, tous lus de la même liste — ne
 * doit y mener.
 */
describe('les vues de la comptabilité', () => {
  /** Le tri décidé par Hugo le 2026-12-15 : le reste est parti en Finance ou aux Réglages. */
  it('se réduisent à la procédure, au pointage et aux blocages', () => {
    expect(COMPTABILITE_VIEWS.map((view) => view.key)).toEqual([
      'procedure-de-prelevement',
      'rattrapages',
      'blocages-prelevement',
    ]);
  });

  it('ne proposent plus « Prélèvement du mois »', () => {
    const links = Object.values(WORKSPACES).flatMap((workspace) =>
      workspace.views.map((view) => view.link),
    );
    expect(links).not.toContain('/comptabilite/prelevement-du-mois');
    expect(COMPTABILITE_VIEWS.map((view) => view.key)).not.toContain('prelevement-du-mois');
  });

  it('gardent la procédure de prélèvement, sous la lecture comptable', () => {
    expect(COMPTABILITE_VIEWS.find((view) => view.key === 'procedure-de-prelevement')).toEqual(
      expect.objectContaining({
        link: '/comptabilite/procedure-de-prelevement',
        needs: 'b2b_accounting:read',
      }),
    );
  });

  /** Parties en Gestion Boutique le 2026-10-26 (décision de Hugo). */
  it('ne proposent plus « Limites de prix », dans aucun espace', () => {
    const links = Object.values(WORKSPACES).flatMap((workspace) =>
      workspace.views.map((view) => view.link),
    );
    expect(links).not.toContain('/comptabilite/limites-de-prix');
    expect(COMPTABILITE_VIEWS.map((view) => view.key)).not.toContain('limites-de-prix');
  });
});
