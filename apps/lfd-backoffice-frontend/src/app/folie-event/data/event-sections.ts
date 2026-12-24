import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import type { FoldTabItem } from 'fold-ng';

import { dayOf, leadingSession } from './event-list';
import { isOver } from './session-sale';

/** Les onglets de la fiche ; la clé est aussi celle de l'adresse, `?volet=`. */
export type EventSection = 'fiche' | 'billetterie' | 'inscrits' | 'tables' | 'porte';

/** Ce que la personne peut lire ici, au-delà du programme. */
export interface SectionRights {
  readonly guests: boolean;
  readonly seating: boolean;
  readonly door: boolean;
}

const SECTIONS: readonly FoldTabItem<EventSection>[] = [
  { key: 'fiche', label: 'L’essentiel', icon: 'info' },
  { key: 'billetterie', label: 'Billetterie', icon: 'tag' },
  { key: 'inscrits', label: 'Inscrits', icon: 'team' },
  { key: 'tables', label: 'Plan de table', icon: 'grid' },
  { key: 'porte', label: 'La porte', icon: 'door' },
];

/** Un onglet vide ne s'affiche pas : sans droit, sans séance, ou sans plan demandé. */
export function sectionsOf(
  event: FolieEventEventView,
  rights: SectionRights,
): readonly FoldTabItem<EventSection>[] {
  const dated = event.sessions.length > 0;
  const shown: Readonly<Record<EventSection, boolean>> = {
    fiche: true,
    billetterie: true,
    inscrits: rights.guests,
    tables: rights.seating && dated && event.needsSeatingPlan,
    porte: rights.door && dated,
  };
  return SECTIONS.filter(({ key }) => shown[key]);
}

/**
 * Où ouvrir la fiche quand l'adresse ne le dit pas : ce qu'on vient y faire — préparer un
 * brouillon, suivre les inscrits, tenir la porte le jour même.
 */
export function openingSection(
  event: FolieEventEventView,
  sections: readonly FoldTabItem<EventSection>[],
  now: number,
): EventSection {
  const has = (key: EventSection) => sections.find((section) => section.key === key)?.key;
  if (event.status === 'draft' || event.status === 'archived') {
    return 'fiche';
  }
  const session = leadingSession(event, now);
  const tonight =
    event.status !== 'cancelled' &&
    session !== null &&
    !isOver(session, now) &&
    (now >= Date.parse(session.startsAt) ||
      dayOf(session.startsAt) === dayOf(new Date(now).toISOString()));
  return (tonight ? has('porte') : undefined) ?? has('inscrits') ?? 'billetterie';
}
