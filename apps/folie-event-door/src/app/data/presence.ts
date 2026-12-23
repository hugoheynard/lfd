import type { FolieEventDoorSentKind } from '@lfd/folie-event-contracts';

import type { KeptPassage, PresenceCounts } from './kept';

/** Le compteur montré à la porte. */
export interface Presence extends PresenceCounts {
  /** Jamais sous zéro : des sorties peuvent arriver avant les entrées d'une autre porte. */
  readonly present: number;
}

const FIELD: Readonly<Record<FolieEventDoorSentKind, keyof PresenceCounts>> = {
  ticket_entry: 'ticketEntries',
  walk_in: 'walkIns',
  exit: 'exits',
};

/** Ces comptes, plus ces passages. */
export function plusPassages(
  counts: PresenceCounts,
  passages: Iterable<{ readonly kind: FolieEventDoorSentKind }>,
): PresenceCounts {
  const next: Record<keyof PresenceCounts, number> = {
    ticketEntries: counts.ticketEntries,
    walkIns: counts.walkIns,
    exits: counts.exits,
  };
  for (const { kind } of passages) {
    next[FIELD[kind]] += 1;
  }
  return next;
}

/** Le compteur du serveur, plus nos passages qu'il ne compte pas encore. */
export function presenceOf(counts: PresenceCounts, ours: Iterable<KeptPassage>): Presence {
  const total = plusPassages(
    counts,
    [...ours].filter(({ seen }) => !seen),
  );
  return { ...total, present: Math.max(0, total.ticketEntries + total.walkIns - total.exits) };
}
