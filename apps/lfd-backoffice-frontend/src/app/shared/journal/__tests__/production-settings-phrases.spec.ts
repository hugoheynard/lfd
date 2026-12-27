import { describe, expect, it } from 'vitest';

import { renderFact, type FactInput } from '../render-fact';

/** **Les phrases des réglages du fournil** (plan `arret-du-plan.md`, lot A1). */

function fact(type: FactInput['type'], payload: Record<string, unknown>): FactInput {
  return {
    type,
    payload,
    subjectType: 'production_settings',
    subjectId: 'production_settings',
    actorName: 'Colette Martin',
    actorType: 'staff',
  };
}

function sentence(input: FactInput): string {
  return renderFact(input).sentence.replace(/\s/gu, ' ');
}

describe('le réglage d’arrêt (production_settings.close_changed)', () => {
  it('dit le mode et ses heures, avant et après, sans rien laisser au détail', () => {
    const changed = fact('production_settings.close_changed', {
      before: { mode: 'manual', closeAt: null, alertAt: '21:00' },
      after: { mode: 'auto', closeAt: '20:30', alertAt: '21:00' },
    });
    expect(sentence(changed)).toBe(
      'Colette Martin a réglé l’arrêt du plan : automatique, alerte à 21:00, arrêt à 20:30 ; c’était manuel, alerte à 21:00',
    );
    expect(renderFact(changed).detail).toEqual([]);
  });
});

describe('qui arrête le plan (production_plan_arrest_setting.updated)', () => {
  it('dit le mode et le secours, avant et après, sans rien laisser au détail', () => {
    const changed = fact('production_plan_arrest_setting.updated', {
      arrest: { mode: 'manual', fallback: { daysBefore: 0, time: '04:00' } },
      previous: { mode: 'automatic' },
    });
    expect(sentence(changed)).toBe(
      'Colette Martin a réglé l’arrêt du plan : manuel, arrêt de secours le jour même à 04:00 ; c’était automatique',
    );
    expect(renderFact(changed).detail).toEqual([]);
  });

  it('nomme la veille', () => {
    const changed = fact('production_plan_arrest_setting.updated', {
      arrest: { mode: 'automatic' },
      previous: { mode: 'manual', fallback: { daysBefore: 1, time: '23:30' } },
    });
    expect(sentence(changed)).toContain('c’était manuel, arrêt de secours la veille à 23:30');
  });
});

describe('les jours fermés (production_closed_day.*)', () => {
  it('dit le jour fermé puis rouvert', () => {
    const payload = { subjectLabel: '2026-12-25', serviceDay: '2026-12-25' };
    expect(sentence(fact('production_closed_day.added', payload))).toMatch(
      /^Colette Martin a fermé le fournil le .*25/u,
    );
    expect(sentence(fact('production_closed_day.removed', payload))).toMatch(
      /^Colette Martin a rouvert le fournil le .*25/u,
    );
  });
});

describe('les destinataires du dossier (production_dossier_recipient.*)', () => {
  const payload = {
    subjectLabel: 'Jeanne Roux',
    kind: 'external',
    staffUserId: null,
  };

  it('dit la personne, ajoutée puis retirée, sans rien laisser au détail', () => {
    const added = fact('production_dossier_recipient.added', payload);
    expect(sentence(added)).toBe(
      'Colette Martin a ajouté Jeanne Roux aux destinataires du dossier du jour',
    );
    expect(renderFact(added).detail).toEqual([]);
    expect(sentence(fact('production_dossier_recipient.removed', payload))).toBe(
      'Colette Martin a retiré Jeanne Roux des destinataires du dossier du jour',
    );
  });
});

describe('le dossier envoyé (production_day.dossier_sent)', () => {
  const payload = {
    subjectLabel: '2026-12-24',
    serviceDay: '2026-12-24',
    sent: 2,
    failed: 0,
    completed: false,
  };

  it('dit le jour et le nombre de destinataires, sans auteur ni détail', () => {
    const sent = { ...fact('production_day.dossier_sent', payload), actorType: 'system' as const };
    expect(sentence(sent)).toMatch(/^Le dossier du .*24.* a été envoyé à 2 destinataires$/u);
    expect(renderFact(sent).detail).toEqual([]);
  });

  it('dit les échecs, et le dossier complété après un retirage', () => {
    const sent = fact('production_day.dossier_sent', { ...payload, failed: 1, completed: true });
    expect(sentence(sent)).toMatch(
      /^Le dossier complété du .*24.* a été envoyé à 2 destinataires \(1 échec\)$/u,
    );
  });
});

describe('le dossier renvoyé (production_day.dossier_resent)', () => {
  it('dit qui, le jour, la version et le nombre de destinataires, sans détail', () => {
    const resent = fact('production_day.dossier_resent', {
      subjectLabel: '2026-12-24',
      serviceDay: '2026-12-24',
      version: 3,
      requested: 2,
    });
    expect(sentence(resent)).toMatch(
      /^Colette Martin a renvoyé le dossier du .*24.* \(version 3\) à 2 destinataires$/u,
    );
    expect(renderFact(resent).detail).toEqual([]);
  });
});

describe('les raccourcis du fournil (production_batch_shortcut.*)', () => {
  const payload = {
    subjectLabel: '1 plaque (VIE-001)',
    sku: 'VIE-001',
    label: '1 plaque',
    pieces: 24,
  };

  it('dit le raccourci et ses pièces, ajouté puis supprimé, sans rien laisser au détail', () => {
    const created = fact('production_batch_shortcut.created', payload);
    expect(sentence(created)).toBe(
      'Colette Martin a ajouté le raccourci du fournil 1 plaque (VIE-001), 24 pièces',
    );
    expect(renderFact(created).detail).toEqual([]);
    expect(sentence(fact('production_batch_shortcut.removed', payload))).toBe(
      'Colette Martin a supprimé le raccourci du fournil 1 plaque (VIE-001), 24 pièces',
    );
  });

  it('dit ce que le raccourci était avant d’être modifié', () => {
    const updated = fact('production_batch_shortcut.updated', {
      ...payload,
      subjectLabel: '1 grande plaque (VIE-001)',
      label: '1 grande plaque',
      pieces: 30,
      previous: { label: '1 plaque', pieces: 24 },
    });
    expect(sentence(updated)).toBe(
      'Colette Martin a modifié le raccourci du fournil 1 grande plaque (VIE-001) : 30 pièces ; c’était « 1 plaque », 24 pièces',
    );
    expect(renderFact(updated).detail).toEqual([]);
  });
});

describe('le rangement du fournil (production_display_settings.updated)', () => {
  it('un fait écrit avant les postes ne parle que des sous-catégories', () => {
    const shown = fact('production_display_settings.updated', {
      showSubcategories: true,
      previous: { showSubcategories: false },
    });
    expect(sentence(shown)).toBe('Colette Martin a affiché les sous-catégories au fournil');
    expect(renderFact(shown).detail).toEqual([]);
  });

  it('dit la bascule en mode prod, et le retour en mode boutique', () => {
    const toWorkstation = fact('production_display_settings.updated', {
      showSubcategories: false,
      grouping: 'workstation',
      previous: { showSubcategories: false, grouping: 'shelf' },
    });
    expect(sentence(toWorkstation)).toBe('Colette Martin a rangé le fournil par poste (mode prod)');
    expect(renderFact(toWorkstation).detail).toEqual([]);
    const toShelf = fact('production_display_settings.updated', {
      showSubcategories: true,
      grouping: 'shelf',
      previous: { showSubcategories: false, grouping: 'workstation' },
    });
    expect(sentence(toShelf)).toBe(
      'Colette Martin a rangé le fournil par rayon (mode boutique) et a affiché les sous-catégories au fournil',
    );
  });

  it('le mode inchangé laisse la phrase des sous-catégories', () => {
    const hidden = fact('production_display_settings.updated', {
      showSubcategories: false,
      grouping: 'workstation',
      previous: { showSubcategories: true, grouping: 'workstation' },
    });
    expect(sentence(hidden)).toBe('Colette Martin a masqué les sous-catégories au fournil');
  });
});

describe('le contenu du dossier (production_display_settings.updated)', () => {
  const base = { showSubcategories: false, grouping: 'shelf' };

  it('dit le format des retraits particuliers', () => {
    const toTable = fact('production_display_settings.updated', {
      ...base,
      dossierPublicPickupLayout: 'table',
      previous: { ...base, dossierPublicPickupLayout: 'sheets' },
    });
    expect(sentence(toTable)).toBe(
      'Colette Martin a rangé les retraits particuliers du dossier en tableau',
    );
    expect(renderFact(toTable).detail).toEqual([]);
  });

  it('dit la procédure de livraison mise au dossier, puis retirée', () => {
    const on = fact('production_display_settings.updated', {
      ...base,
      dossierDeliveryProcedure: true,
      previous: { ...base, dossierDeliveryProcedure: false },
    });
    expect(sentence(on)).toBe(
      'Colette Martin a fait imprimer la procédure de livraison sur les bons et BL du dossier',
    );
    expect(renderFact(on).detail).toEqual([]);
    const off = fact('production_display_settings.updated', {
      ...base,
      dossierDeliveryProcedure: false,
      previous: { ...base, dossierDeliveryProcedure: true },
    });
    expect(sentence(off)).toBe(
      'Colette Martin a retiré la procédure de livraison des bons et BL du dossier',
    );
  });

  it('ne dit rien de la procédure quand un fait ancien ne la porte pas', () => {
    const old = fact('production_display_settings.updated', {
      ...base,
      dossierLineOrder: 'alphabetical',
      previous: { ...base, dossierLineOrder: 'quantity', dossierDeliveryProcedure: false },
    });
    expect(sentence(old)).toBe(
      'Colette Martin a classé les produits du dossier par ordre alphabétique',
    );
  });

  it('dit l’ordre alphabétique, sans parler des sous-catégories', () => {
    const sorted = fact('production_display_settings.updated', {
      ...base,
      dossierLineOrder: 'alphabetical',
      dossierCalendar: true,
      previous: { ...base, dossierLineOrder: 'quantity', dossierCalendar: true },
    });
    expect(sentence(sorted)).toBe(
      'Colette Martin a classé les produits du dossier par ordre alphabétique',
    );
    expect(renderFact(sorted).detail).toEqual([]);
  });

  it('dit les pages par tranche horaire retirées', () => {
    const removed = fact('production_display_settings.updated', {
      ...base,
      dossierLineOrder: 'quantity',
      dossierCalendar: false,
      previous: { ...base, dossierLineOrder: 'quantity', dossierCalendar: true },
    });
    expect(sentence(removed)).toBe(
      'Colette Martin a retiré du dossier les pages par tranche horaire',
    );
  });

  it('nomme les parties retirées et celles remises', () => {
    const changed = fact('production_display_settings.updated', {
      ...base,
      dossierHiddenParts: ['cover', 'deliveryNotes'],
      previous: { ...base, dossierHiddenParts: ['cover', 'crates'] },
    });
    expect(sentence(changed)).toBe(
      'Colette Martin a retiré du dossier : BL et a remis au dossier : récupération de contenant',
    );
  });
});

describe('le suivi du fournil (production_tracking_settings.updated)', () => {
  it('dit le niveau et la marge, avant et après', () => {
    const changed = fact('production_tracking_settings.updated', {
      level: 'simple',
      marginMinutes: 20,
      previous: { level: 'always_green', marginMinutes: 15 },
    });
    expect(sentence(changed)).toBe(
      'Colette Martin a réglé le suivi du fournil : simple, marge de 20 min ; c’était toujours vert, marge de 15 min',
    );
    expect(renderFact(changed).detail).toEqual([]);
  });
});
