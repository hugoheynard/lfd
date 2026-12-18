import type {
  FolieEventDoorAccessState,
  FolieEventDoorFlaggedPassageView,
  FolieEventDoorPassageKind,
  FolieEventDoorPassageOutcome,
} from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant } from 'fold-ng';

export const DOOR_ACCESS_STATE_LABELS: Readonly<Record<FolieEventDoorAccessState, string>> = {
  pending: 'En attente',
  opened: 'Ouvert',
  expired: 'Expiré',
  revoked: 'Coupé',
};

export const DOOR_ACCESS_STATE_BADGES: Readonly<
  Record<FolieEventDoorAccessState, FoldBadgeVariant>
> = {
  pending: 'info',
  opened: 'success',
  expired: 'neutral',
  revoked: 'neutral',
};

/** Les classements qui se signalent, en mots ; les autres n'ont rien à dire. */
const OUTCOME_LABELS: Readonly<Partial<Record<FolieEventDoorPassageOutcome, string>>> = {
  duplicate: 'Doublon',
  cancelled: 'Billet annulé',
  foreign: 'Billet d’ailleurs',
  unknown: 'Inconnu',
};

export const PASSAGE_KIND_LABELS: Readonly<Record<FolieEventDoorPassageKind, string>> = {
  ticket_entry: 'Entrée avec billet',
  walk_in: 'Entrée sans billet',
  exit: 'Sortie',
};

const AFTER_SERVICE = 'Après le service';

/** Pourquoi un passage est signalé : son classement, et « après le service » s'il y a lieu. */
export function flaggedReasons(passage: FolieEventDoorFlaggedPassageView): readonly string[] {
  const outcome = OUTCOME_LABELS[passage.outcome];
  return [
    ...(outcome === undefined ? [] : [outcome]),
    ...(passage.afterService ? [AFTER_SERVICE] : []),
  ];
}

const TIME = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** « 18 déc., 21:04:12 », à l'heure de Paris. */
export function passageTimeLabel(iso: string): string {
  return TIME.format(new Date(iso));
}

const CLOCK = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
});

/** « 21:04 », à l'heure de Paris. */
export function clockLabel(iso: string): string {
  return CLOCK.format(new Date(iso));
}
